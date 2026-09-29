// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Loopback, private, link-local (incl. 169.254.169.254 cloud metadata), CGNAT (incl.
// Alibaba metadata 100.100.100.200), documentation, benchmarking, multicast and reserved.
/** IPv4 ranges a server-side fetch of a user-supplied URL must never reach. */
export const PUBLIC_FETCH_BLOCKED_IPV4_CIDRS: readonly string[] = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
  "255.255.255.255/32",
];

// fc00::/7 covers AWS's IPv6 metadata address fd00:ec2::254; 2001::/23 covers Teredo.
/** IPv6 ranges a server-side fetch of a user-supplied URL must never reach. */
export const PUBLIC_FETCH_BLOCKED_IPV6_CIDRS: readonly string[] = [
  "::/128",
  "::1/128",
  "100::/64",
  "2001::/23",
  "2001:db8::/32",
  "fc00::/7",
  "fe80::/10",
  "fec0::/10",
  "ff00::/8",
];

/** Ports a user-supplied URL may name; an empty port means the scheme default. */
export const PUBLIC_FETCH_ALLOWED_PORTS: readonly string[] = ["80", "443"];

// Defence in depth: DNS is still checked, these just never reach a lookup.
/** Hostnames, and hostname suffixes, refused before any lookup. */
export const PUBLIC_FETCH_BLOCKED_HOSTNAME_SUFFIXES: readonly string[] = [
  "localhost",
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
];

/** How long one fetch, redirects included, may take. */
export const PUBLIC_FETCH_DEFAULT_TIMEOUT_MS = 15_000;

/** Largest decoded body one fetch reads. */
export const PUBLIC_FETCH_DEFAULT_MAX_BYTES = 5_242_880;

/** Redirect hops one fetch follows, each re-checked. */
export const PUBLIC_FETCH_MAX_REDIRECTS = 5;

/** Statuses whose Retry-After header is read into a retry time. */
export const PUBLIC_FETCH_RETRY_AFTER_STATUSES: readonly number[] = [429, 503];

/** RFC 9309's parse floor: robots.txt past this is ignored. */
export const ROBOTS_TXT_MAX_BYTES = 512_000;
