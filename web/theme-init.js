(function () {
  var key = "quota-radar:theme";
  var preference = "system";
  try {
    var stored = window.localStorage.getItem(key);
    if (stored === "light" || stored === "dark" || stored === "system") {
      preference = stored;
    }
  } catch (error) {
    // Storage may be unavailable in private mode; fall back to system.
  }
  var resolved = preference;
  if (preference === "system") {
    resolved =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  }
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = preference;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", resolved === "dark" ? "#070c17" : "#f4f6fb");
  }
})();
