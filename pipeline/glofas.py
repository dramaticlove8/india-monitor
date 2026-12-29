#!/usr/bin/env python3
"""GloFAS river flood forecast for India (floods layer).

Reads the GloFAS v5.0 control forecast of "average river discharge in the last 24 hours" for an
India box from the Copernicus Early Warning Data Store (EWDS), takes each river cell's highest
value over the next 10 days, and compares it with the GloFAS v5.0 return-period thresholds
(2, 5 and 20-year flow). Writes the river points that go above a threshold to a small JSON file.

This is a forecast for information only, not a flood warning (CEMS-FLOODS licence): only Indian
national and state bodies issue flood warnings. Credit: "Generated using Copernicus Emergency
Management Service information <year>".

Needs: numpy, netCDF4, cdsapi (pip install numpy netCDF4 "cdsapi>=0.7.4").
The EWDS token comes from the EWDS_API_KEY environment variable (a GitHub secret); it is never
written anywhere. Usage:
  python pipeline/glofas.py --out web/public/data/glofas.json --cache pipeline/.cache/glofas
Exit code 0 also when the forecast is not out yet: the old file is then kept unchanged.
"""

import argparse
import datetime as dt
import json
import math
import os
import sys
import urllib.request

# India and its river basins (N, W, S, E). Includes the upstream Ganga and Brahmaputra areas.
AREA = [37.5, 67.5, 6.0, 98.0]
LEADS = [str(h) for h in range(24, 241, 24)]  # next 10 days
MIN_RL2 = 300.0  # m3/s: only rivers whose 2-year flow is at least this (bigger rivers)
BUCKET = 0.25  # degrees: keep the strongest cell in each box, so one river reach gives one point
MAX_POINTS = 400
THR_URL = ("https://confluence.ecmwf.int/download/attachments/242067380/"
           "flood_threshold_glofas_v5_rl_{rp}.nc?api=v2")
RPS = ["2.0", "5.0", "20.0"]
EWDS_URL = "https://ewds.climate.copernicus.eu/api"
UA = "IndiaMonitor-floods/0.1 (+https://github.com/dramaticlove8/india-monitor)"


def log(*a):
    print("[glofas]", *a, flush=True)


def coord(ds, names):
    for n in names:
        if n in ds.variables:
            return n
    raise KeyError(f"none of {names} in file: {list(ds.variables)}")


def filled(a):
    import numpy as np
    return np.ma.filled(np.ma.asarray(a, dtype="float64"), np.nan)


def load_thresholds(cache):
    """Return (lat, lon, {rp: grid}) for the India box from the cached global threshold files."""
    import netCDF4
    import numpy as np
    os.makedirs(cache, exist_ok=True)
    out = {}
    lat = lon = None
    for rp in RPS:
        path = os.path.join(cache, f"flood_threshold_glofas_v5_rl_{rp}.nc")
        if not os.path.exists(path):
            log("downloading threshold file", os.path.basename(path))
            req = urllib.request.Request(THR_URL.format(rp=rp), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=300) as r, open(path + ".part", "wb") as f:
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    f.write(b)
            os.replace(path + ".part", path)
        with netCDF4.Dataset(path) as ds:
            la_n = coord(ds, ["lat", "latitude"])
            lo_n = coord(ds, ["lon", "longitude"])
            la = filled(ds.variables[la_n][:])
            lo = filled(ds.variables[lo_n][:])
            vn = next(v for v in ds.variables if v.startswith("rl"))
            ii = np.where((la <= AREA[0]) & (la >= AREA[2]))[0]
            jj = np.where((lo >= AREA[1]) & (lo <= AREA[3]))[0]
            grid = filled(ds.variables[vn][ii.min():ii.max() + 1, jj.min():jj.max() + 1])
            out[rp] = grid
            lat, lon = la[ii.min():ii.max() + 1], lo[jj.min():jj.max() + 1]
    return lat, lon, out


def fetch_forecast(day, target):
    import cdsapi
    key = os.environ.get("EWDS_API_KEY", "").strip()
    if not key:
        raise RuntimeError("EWDS_API_KEY is not set")
    c = cdsapi.Client(url=EWDS_URL, key=key, quiet=True, progress=False, wait_until_complete=True,
                      timeout=120, retry_max=3)
    req = {
        "system_version": "version_5_0",
        "forcing": "ecmwf_ifs",
        "product_type": ["control_forecast"],
        "timespan": ["time_mean"],
        "variable": ["average_river_discharge_in_the_last_24_hours"],
        "year": [f"{day.year}"],
        "month": [f"{day.month:02d}"],
        "day": [f"{day.day:02d}"],
        "leadtime_hour": LEADS,
        "data_format": "netcdf",
        "download_format": "unarchived",
        "area": AREA,
    }
    log("requesting control forecast for", day.isoformat())
    c.retrieve("cems-glofas-forecast", req, target)


def read_forecast(path):
    """Return (lat, lon, peak discharge grid, peak lead index grid)."""
    import netCDF4
    import numpy as np
    with netCDF4.Dataset(path) as ds:
        la_n = coord(ds, ["latitude", "lat"])
        lo_n = coord(ds, ["longitude", "lon"])
        lat = filled(ds.variables[la_n][:])
        lon = filled(ds.variables[lo_n][:])
        var = next(v for v in ds.variables.values()
                   if la_n in v.dimensions and lo_n in v.dimensions and v.ndim >= 3)
        log("forecast variable", var.name, var.dimensions, var.shape)
        data = filled(var[:])
        dims = list(var.dimensions)
        lead_ax = next((k for k, d in enumerate(dims) if "step" in d or "lead" in d), None)
        if lead_ax is None:
            lead_ax = next(k for k, d in enumerate(dims) if d not in (la_n, lo_n) and data.shape[k] > 1)
        # Put lead first, latitude and longitude last, fold anything else (a single date) away.
        order = [lead_ax] + [k for k in range(data.ndim) if k not in (lead_ax, dims.index(la_n), dims.index(lo_n))] \
            + [dims.index(la_n), dims.index(lo_n)]
        data = np.transpose(data, order).reshape(data.shape[lead_ax], -1, len(lat), len(lon))
        data = np.nanmax(data, axis=1)
        all_nan = np.all(np.isnan(data), axis=0)
        peak = np.where(all_nan, np.nan, np.nanmax(np.where(np.isnan(data), -np.inf, data), axis=0))
        peak_i = np.argmax(np.where(np.isnan(data), -np.inf, data), axis=0)
    return lat, lon, peak, peak_i


def points(tlat, tlon, thr, flat, flon, peak, peak_i):
    import numpy as np
    # Match the forecast grid to the threshold grid by nearest cell (both are 0.05 degrees).
    ri = np.rint((flat - tlat[0]) / (tlat[1] - tlat[0])).astype(int)
    rj = np.rint((flon - tlon[0]) / (tlon[1] - tlon[0])).astype(int)
    ok_i = (ri >= 0) & (ri < len(tlat))
    ok_j = (rj >= 0) & (rj < len(tlon))
    rl = {rp: np.full(peak.shape, np.nan) for rp in RPS}
    for rp in RPS:
        g = thr[rp]
        sub = g[np.ix_(ri.clip(0, len(tlat) - 1), rj.clip(0, len(tlon) - 1))]
        sub[~ok_i, :] = np.nan
        sub[:, ~ok_j] = np.nan
        rl[rp] = sub
    big = rl["2.0"] >= MIN_RL2
    over = big & np.isfinite(peak) & (peak >= rl["2.0"])
    ii, jj = np.where(over)
    best = {}
    for i, j in zip(ii.tolist(), jj.tolist()):
        q = float(peak[i, j])
        r2, r5, r20 = (float(rl[rp][i, j]) for rp in RPS)
        level = 20 if q >= r20 else 5 if q >= r5 else 2
        key = (math.floor(flat[i] / BUCKET), math.floor(flon[j] / BUCKET))
        ratio = q / r2
        if key in best and best[key]["_r"] >= ratio:
            continue
        best[key] = {
            "lat": round(float(flat[i]), 3), "lon": round(float(flon[j]), 3),
            "level": level, "q": round(q), "rl2": round(r2), "rl5": round(r5), "rl20": round(r20),
            "peakDay": int(peak_i[i, j]) + 1, "_r": ratio,
        }
    pts = sorted(best.values(), key=lambda p: (-p["level"], -p["_r"]))[:MAX_POINTS]
    for p in pts:
        del p["_r"]
    # Check numbers, so a run with no points can be told apart from a grid or unit mismatch.
    with_fc = big & np.isfinite(peak)
    ratio = np.where(with_fc, peak / np.where(big, rl["2.0"], np.nan), np.nan)
    vals = ratio[np.isfinite(ratio)]
    stats = {
        "riverCells": int(big.sum()),
        "riverCellsWithForecast": int(with_fc.sum()),
        "cellsOver2y": int(over.sum()),
        "ratioMedian": round(float(np.median(vals)), 3) if vals.size else None,
        "ratioP99": round(float(np.percentile(vals, 99)), 3) if vals.size else None,
        "ratioMax": round(float(vals.max()), 3) if vals.size else None,
    }
    if vals.size:
        k = np.nanargmax(ratio)
        i, j = np.unravel_index(k, ratio.shape)
        stats["highest"] = {"lat": round(float(flat[i]), 3), "lon": round(float(flon[j]), 3),
                            "q": round(float(peak[i, j])), "rl2": round(float(rl["2.0"][i, j]))}
    return pts, stats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default="pipeline/.cache/glofas")
    ap.add_argument("--date", help="forecast date YYYY-MM-DD (default: today, else yesterday, UTC)")
    ap.add_argument("--force", action="store_true", help="fetch even if the file already has that date")
    a = ap.parse_args()

    old = None
    if os.path.exists(a.out):
        try:
            with open(a.out, encoding="utf8") as f:
                old = json.load(f)
        except Exception:
            old = None

    today = dt.datetime.now(dt.timezone.utc).date()
    days = [dt.date.fromisoformat(a.date)] if a.date else [today, today - dt.timedelta(days=1)]
    if old and not a.force and old.get("forecastDate") in {d.isoformat() for d in days[:1]}:
        log("already have the forecast of", old["forecastDate"], "- nothing to do")
        return 0
    if old and not a.force and not a.date and old.get("forecastDate") == days[1].isoformat():
        days = days[:1]  # yesterday is in already: only today's can be newer

    os.makedirs(a.cache, exist_ok=True)
    target = os.path.join(a.cache, "forecast.nc")
    got = None
    for d in days:
        try:
            fetch_forecast(d, target)
            got = d
            break
        except Exception as e:  # not out yet, queue, or no access
            log("forecast for", d.isoformat(), "not read:", str(e)[:300])
    if not got:
        log("no new forecast; keeping the old file")
        return 0

    tlat, tlon, thr = load_thresholds(a.cache)
    flat, flon, peak, peak_i = read_forecast(target)
    pts, stats = points(tlat, tlon, thr, flat, flon, peak, peak_i)
    year = got.year
    out = {
        "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "forecastDate": got.isoformat(),
        "system": "GloFAS v5.0",
        "product": "control forecast (one model run), highest daily river flow in the next 10 days",
        "leadDays": len(LEADS),
        "minRl2": MIN_RL2,
        "area": AREA,
        "stats": stats,
        "points": pts,
        "source": {
            "name": "Copernicus Emergency Management Service, Global Flood Awareness System (GloFAS)",
            "url": "https://global-flood.emergency.copernicus.eu/",
            "dataUrl": "https://ewds.climate.copernicus.eu/datasets/cems-glofas-forecast",
            "licence": "CEMS-FLOODS datasets licence",
            "licenceUrl": "https://ewds.climate.copernicus.eu/datasets/cems-glofas-forecast?tab=download",
            "credit": f"Contains modified Copernicus Emergency Management Service information {year}",
        },
        "note": "Forecast for information only, not a flood warning. Only Indian national and state "
                "bodies (CWC, IMD, state disaster authorities) issue flood warnings.",
    }
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, a.out)
    by = {lv: sum(1 for p in pts if p["level"] == lv) for lv in (2, 5, 20)}
    log(f"wrote {a.out}: {len(pts)} points (2y {by[2]}, 5y {by[5]}, 20y {by[20]}); {stats}")
    try:
        os.remove(target)
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
