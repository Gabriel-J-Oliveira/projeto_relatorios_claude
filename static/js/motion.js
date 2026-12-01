(() => {
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canRevealTheme = typeof document.startViewTransition === 'function'
    && CSS.supports('selector(::view-transition-new(root))')
    && CSS.supports('clip-path', 'circle(0px at 0px 0px)');
  let requestedTheme = root.dataset.bsTheme;
  let changingTheme = false;
  let activeTransition;

  function syncThemeButton() {
    document.getElementById('theme-toggle')?.setAttribute(
      'aria-pressed', String(root.dataset.bsTheme === 'dark')
    );
  }

  function applyTheme(theme) {
    root.dataset.bsTheme = theme;
    syncThemeButton();
  }

  async function revealTheme(theme, button) {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.ceil(Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    )) + 1;
    const geometry = {
      '--rv-theme-origin-x': x,
      '--rv-theme-origin-y': y,
      '--rv-theme-radius': radius,
    };
    for (const [property, value] of Object.entries(geometry)) {
      root.style.setProperty(property, `${value}px`);
    }
    root.classList.add('rv-theme-transition');

    try {
      activeTransition = document.startViewTransition(() => applyTheme(theme));
      // A browser can skip snapshots (for example on window resize).
      activeTransition.ready.catch(() => {});
      await activeTransition.finished;
    } catch {
      applyTheme(theme);
    } finally {
      activeTransition = undefined;
      root.classList.remove('rv-theme-transition');
      for (const property of Object.keys(geometry)) root.style.removeProperty(property);
    }
  }

  async function flushTheme() {
    changingTheme = true;
    try {
      // Keep the latest intent without interrupting the current snapshot.
      while (requestedTheme !== root.dataset.bsTheme) {
        const next = requestedTheme;
        const button = document.getElementById('theme-toggle');
        if (canRevealTheme && !reducedMotion.matches && !document.hidden && button) {
          await revealTheme(next, button);
        } else {
          applyTheme(next);
        }
      }
    } finally {
      changingTheme = false;
    }
  }

  function isThemeClick(event) {
    if (event.target.closest?.('#theme-toggle')) return true;
    // During a root snapshot, the browser can retarget pointer input to the document root.
    if (!activeTransition || event.detail === 0 || (event.target !== root && event.target !== document.body)) {
      return false;
    }
    const rect = document.getElementById('theme-toggle')?.getBoundingClientRect();
    return rect && event.clientX >= rect.left && event.clientX < rect.right
      && event.clientY >= rect.top && event.clientY < rect.bottom;
  }

  document.addEventListener('click', event => {
    if (!isThemeClick(event)) return;
    const current = changingTheme ? requestedTheme : root.dataset.bsTheme;
    requestedTheme = current === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('theme', requestedTheme);
    } catch {
      // The theme remains usable when storage is unavailable.
    }
    if (!changingTheme) void flushTheme();
  });

  reducedMotion.addEventListener?.('change', event => {
    if (event.matches) activeTransition?.skipTransition();
  });
  document.addEventListener('htmx:afterSwap', syncThemeButton);
  syncThemeButton();

  // Bootstrap owns display, focus and aria-expanded; inert only covers the visual exit.
  for (const [name, inert] of [['shown', false], ['hidden', true]]) {
    document.addEventListener(`${name}.bs.dropdown`, event => {
      const menu = event.target.nextElementSibling;
      if (menu?.classList.contains('rv-motion-menu')) menu.inert = inert;
    });
  }
})();
