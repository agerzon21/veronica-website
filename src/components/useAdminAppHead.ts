import { useEffect } from 'react';

/**
 * Makes /admin an app on Vero's iPhone (2026-12-17): Safari's Share, Add to
 * Home Screen gives an icon called "Vero Admin" that opens straight into the
 * admin, full screen, with no address bar.
 *
 * Set on the page's head while the admin is open and put back when it closes,
 * so the public site keeps its own icon and adding the HOME page to a home
 * screen still opens the site. index.html carries the site's apple-touch-icon;
 * that one link is pointed at the admin icon here rather than a second one
 * added, because iOS picks between two links unpredictably.
 *
 * The status bar is "default" (dark words on light), because the admin's
 * ground is light; black-translucent would put white words on it.
 *
 * The page itself is painted the admin's ground too (2026-12-20): the body is
 * white, and iOS shows the body when she pulls past the top or the bottom, so
 * the app showed a white band on a cream screen.
 */
export const ADMIN_GROUND = '#f3f0ea';

const META: [string, string][] = [
  ['apple-mobile-web-app-capable', 'yes'],
  ['mobile-web-app-capable', 'yes'],
  ['apple-mobile-web-app-title', 'Vero Admin'],
  ['apple-mobile-web-app-status-bar-style', 'default'],
  ['theme-color', ADMIN_GROUND],
];

export function useAdminAppHead() {
  useEffect(() => {
    const added: Element[] = [];
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = '/admin.webmanifest';
    document.head.appendChild(manifest);
    added.push(manifest);
    for (const [name, content] of META) {
      const m = document.createElement('meta');
      m.name = name;
      m.content = content;
      document.head.appendChild(m);
      added.push(m);
    }
    const icon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    const siteIcon = icon?.getAttribute('href') ?? null;
    if (icon) icon.setAttribute('href', '/assets/images/admin-icon-180.png');
    const root = document.documentElement;
    const body = document.body;
    const rootBg = root.style.backgroundColor;
    const bodyBg = body.style.backgroundColor;
    root.style.backgroundColor = ADMIN_GROUND;
    body.style.backgroundColor = ADMIN_GROUND;
    return () => {
      added.forEach((el) => el.remove());
      if (icon && siteIcon) icon.setAttribute('href', siteIcon);
      root.style.backgroundColor = rootBg;
      body.style.backgroundColor = bodyBg;
    };
  }, []);
}
