// Hash routes, so the site works on any static host with no server setup.
//   #/              home
//   #/state/MH      state page
//   #/search/<q>    search results
//   #/page/<name>   info pages (sources, corrections, privacy, contact)

export type Route =
  | { name: 'home' }
  | { name: 'state'; code: string }
  | { name: 'search'; query: string }
  | { name: 'page'; page: string };

export function parseRoute(hash = location.hash): Route {
  const parts = hash.replace(/^#\/?/, '').split('/');
  const [head, ...rest] = parts;
  const arg = decodeURIComponent(rest.join('/'));
  switch (head) {
    case 'state':
      return { name: 'state', code: arg.toUpperCase() };
    case 'search':
      return { name: 'search', query: arg };
    case 'page':
      return { name: 'page', page: arg };
    default:
      return { name: 'home' };
  }
}

export function go(path: string): void {
  location.hash = path;
}
