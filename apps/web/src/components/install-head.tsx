import { INSTALL_APPS, type InstallApp } from '@/lib/offline/install-apps';

/**
 * Tags that make a surface installable. React moves them to <head>. They are not in `metadata`
 * because Next streams the dynamic one into <body>, where browsers ignore the manifest.
 */
export function InstallHead({ app }: { app: InstallApp }) {
  const { manifest, title, appleIcon } = INSTALL_APPS[app];
  return (
    <>
      <link rel="manifest" href={manifest} />
      <link rel="apple-touch-icon" href={appleIcon} />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content={title} />
      <meta
        name="apple-mobile-web-app-status-bar-style"
        content={app === 'driver' ? 'black-translucent' : 'default'}
      />
    </>
  );
}
