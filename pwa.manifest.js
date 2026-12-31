// The web app manifest (used by vite.config.js).
export default {
  // Which installed app this is. Never change it: a new id is a second app.
  // "/pos" was the old start_url, so earlier installs stay the same app.
  id: "/pos",
  name: "Smart Counter POS",
  short_name: "Smart Counter",
  description: "Every branch, one place: counter, stock and sales for your shops",
  // Sends each person to their own start page (see App.jsx)
  start_url: "/app",
  scope: "/",
  display: "standalone",
  orientation: "any",
  // A link opened while the app is open only brings it forward, so nothing
  // half typed is lost. Never use navigate-existing or navigate-new.
  launch_handler: { client_mode: ["focus-existing", "auto"] },
  // --primary / --surface from src/design-system/tokens.css
  theme_color: "#4F46E5",
  background_color: "#F8FAFC",
  // Generated from public/app-icon*.svg (see design-system/Logo.jsx). Chrome keeps
  // an icon URL for good: a changed picture needs a new file name (-v3, ...).
  icons: [
    { src: "/icon-192-v2.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512-v2.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/maskable-192-v2.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/maskable-512-v2.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    { src: "/app-icon-rounded-v2.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
  ],
  // Shown in the browser's install dialog
  screenshots: [
    { src: "/landing/owner-home-light.webp", sizes: "1440x900", type: "image/webp", form_factor: "wide", label: "Owner home" },
    { src: "/landing/counter-light.webp", sizes: "1440x900", type: "image/webp", form_factor: "wide", label: "Counter" },
    { src: "/landing/counter-phone-light@2x.webp", sizes: "780x1688", type: "image/webp", form_factor: "narrow", label: "Counter" },
  ],
};
