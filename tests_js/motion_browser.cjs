const assert = require('node:assert/strict');
const {mkdirSync} = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const {MOTION_URL: url, MOTION_SESSION: session, MOTION_EVIDENCE: output} = process.env;
const themeButton = page => page.locator('#theme-toggle');
const state = page => page.locator('html').getAttribute('data-bs-theme');
const settled = page => page.waitForFunction(() =>
  !document.documentElement.classList.contains('rv-theme-transition'));
const screenshot = (page, name) => output && page.screenshot({path: path.join(output, name + '.png')});

async function reveal(page, next, evidence, touch = false) {
  const button = themeButton(page);
  const rect = await button.boundingBox();
  assert.equal(rect.width, 34);
  assert.equal(rect.height, 34);
  if (touch) await button.tap();
  else await button.click();
  await page.waitForFunction(() =>
    document.getAnimations().some(animation => animation.animationName === 'rv-theme-reveal'));
  const transition = await page.evaluate(() => {
    const root = document.documentElement;
    const animation = document.getAnimations().find(a => a.animationName === 'rv-theme-reveal');
    animation.pause();
    animation.currentTime = 135;
    return {
      x: parseFloat(root.style.getPropertyValue('--rv-theme-origin-x')),
      y: parseFloat(root.style.getPropertyValue('--rv-theme-origin-y')),
      radius: parseFloat(root.style.getPropertyValue('--rv-theme-radius')),
      time: animation.effect.getTiming().duration,
      clip: getComputedStyle(root, '::view-transition-new(root)').clipPath,
      old: getComputedStyle(root, '::view-transition-old(root)').animationName,
      icons: document.getAnimations().some(a => a.animationName === 'rv-theme-icon-in'),
    };
  });
  assert.equal(transition.x, rect.x + rect.width / 2);
  assert.equal(transition.y, rect.y + rect.height / 2);
  assert.equal(transition.time, 850);
  assert.equal(transition.old, 'none');
  assert.ok(transition.icons, 'The existing moon and sun are animated');
  const currentRadius = Number(transition.clip.match(/^circle\(([\d.]+)px/)[1]);
  assert.ok(currentRadius > 0 && currentRadius < transition.radius);
  await screenshot(page, evidence);
  await page.evaluate(() => document.getAnimations().find(a => a.animationName === 'rv-theme-reveal').play());
  await settled(page);
  assert.equal(await state(page), next);
  assert.equal(await button.getAttribute('aria-pressed'), String(next === 'dark'));
  assert.equal(await page.evaluate(() => localStorage.getItem('theme')), next);
}

async function menus(page, theme, mobile = false) {
  for (const id of ['navbar-notifications', 'navbar-profile']) {
    const button = page.locator(`[aria-controls="${id}"]`);
    const menu = page.locator('#' + id);
    await button.focus();
    await page.keyboard.press('Enter');
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    const style = await menu.evaluate(element => {
      const css = getComputedStyle(element);
      return {bg: css.backgroundColor, blur: css.backdropFilter, motion: css.transitionProperty};
    });
    assert.match(style.bg, /^rgba\(/);
    assert.equal(style.blur, 'blur(12px)');
    assert.match(style.motion, /display/);
    await page.waitForFunction(id => getComputedStyle(document.getElementById(id)).opacity === '1', id);
    const rect = await menu.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= page.viewportSize().width,
      `Menu ${id} outside viewport: ${JSON.stringify(rect)}`);
    await screenshot(page, `${mobile ? 'mobile' : 'desktop'}-${theme}-${id}`);
    if (id === 'navbar-profile') {
      await page.keyboard.press('ArrowDown');
      assert.match(await page.locator(':focus').innerText(), /Meu perfil/);
    } else {
      assert.equal(await menu.getByRole('link').count(), 1);
      const link = menu.getByRole('link');
      await page.keyboard.press('Tab');
      assert.equal(await link.evaluate(element => document.activeElement === element), true);
    }
    await menu.evaluate(element => {
      document.addEventListener('hidden.bs.dropdown', () => {
        window.rvMenuClosing = {
          inert: element.inert,
          events: getComputedStyle(element).pointerEvents,
          fading: element.getAnimations().some(animation => animation.transitionProperty === 'opacity'),
        };
      }, {once: true});
    });
    await page.keyboard.press('Escape');
    const closing = await page.evaluate(() => window.rvMenuClosing);
    assert.deepEqual(closing, {inert: true, events: 'none', fading: true});
    await menu.waitFor({state: 'hidden'});
    assert.equal(await button.getAttribute('aria-expanded'), 'false');
    assert.equal(await button.evaluate(element => document.activeElement === element), true);
  }
}

(async () => {
  if (output) mkdirSync(output, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.RELATORIO_BROWSER});
  const open = async (options = {}, init) => {
    const context = await browser.newContext({ignoreHTTPSErrors: true, ...options});
    context.setDefaultTimeout(10000);
    if (init) await context.addInitScript(init);
    await context.addCookies([{name: 'sessionid', value: session, url}]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto(url, {waitUntil: 'load'});
    assert.equal(response.status(), 200);
    assert.equal(page.url(), url);
    assert.equal(await page.evaluate(() => window.bootstrap.Dropdown.VERSION), '5.3.3');
    const favicon = await page.locator('link[rel="icon"]').getAttribute('href');
    assert.match(favicon, /favicon\.ico(?:\?|$)/i);
    const iconResponse = await page.request.get(new URL(favicon, page.url()).toString());
    assert.equal(iconResponse.status(), 200);
    const iconBytes = await iconResponse.body();
    assert.deepEqual([...iconBytes.subarray(0, 4)], [0, 0, 1, 0]);
    return {context, page, errors};
  };

  try {
    const desktop = await open({viewport: {width: 1280, height: 768}});
    const page = desktop.page;
    await reveal(page, 'dark', 'desktop-claro-para-escuro');
    await menus(page, 'dark');
    await page.reload({waitUntil: 'domcontentloaded'});
    assert.equal(await state(page), 'dark');
    assert.equal(await themeButton(page).getAttribute('aria-pressed'), 'true');
    await reveal(page, 'light', 'desktop-escuro-para-claro');
    await menus(page, 'light');

    // Click again while the first snapshot is still active: two clicks cancel.
    const center = await themeButton(page).boundingBox();
    const clickTheme = () => page.mouse.click(center.x + center.width / 2, center.y + center.height / 2);
    await clickTheme();
    await page.waitForFunction(() => document.documentElement.classList.contains('rv-theme-transition'));
    await clickTheme();
    assert.equal(await page.evaluate(() => localStorage.getItem('theme')), 'light');
    await settled(page);
    assert.equal(await state(page), 'light');
    assert.deepEqual(desktop.errors, []);
    await desktop.context.close();

    const mobile = await open({viewport: {width: 360, height: 780}, isMobile: true, hasTouch: true});
    await menus(mobile.page, 'light', true);
    await reveal(mobile.page, 'dark', 'mobile-claro-para-escuro', true);
    await menus(mobile.page, 'dark', true);
    assert.deepEqual(mobile.errors, []);
    await mobile.context.close();

    const reduced = await open({reducedMotion: 'reduce'}, () => {
      window.rvNativeCalls = 0;
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = callback => {
        window.rvNativeCalls++;
        return start(callback);
      };
    });
    await themeButton(reduced.page).press('Space');
    assert.equal(await state(reduced.page), 'dark');
    assert.equal(await reduced.page.locator('html').evaluate(root =>
      getComputedStyle(root).getPropertyValue('--rv-motion-standard').trim()), '0ms');
    assert.equal(await reduced.page.evaluate(() => window.rvNativeCalls), 0);
    await reduced.page.locator('[aria-controls="navbar-profile"]').click();
    const reducedMenu = reduced.page.locator('#navbar-profile');
    assert.equal(await reducedMenu.evaluate(element => getComputedStyle(element).opacity), '1');
    assert.equal(await reducedMenu.evaluate(element => element.getAnimations().length), 0);
    await reduced.page.keyboard.press('Escape');
    assert.equal(await reducedMenu.evaluate(element => getComputedStyle(element).display), 'none');
    assert.deepEqual(reduced.errors, []);
    await reduced.context.close();

    const fallback = await open({}, () => {
      Object.defineProperty(document, 'startViewTransition', {value: undefined});
    });
    await themeButton(fallback.page).click();
    assert.equal(await state(fallback.page), 'dark');
    assert.equal(await fallback.page.evaluate(() => localStorage.getItem('theme')), 'dark');
    // Exercise the opaque CSS branch without needing a legacy browser build.
    await fallback.context.route('**/motion.css?*', async route => {
      const css = await route.fetch();
      await route.fulfill({response: css, body: (await css.text()).replace(
        '@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))',
        '@supports (rv-unsupported-property: none)',
      )});
    });
    await fallback.page.reload();
    await fallback.page.locator('[aria-controls="navbar-profile"]').click();
    const solid = await fallback.page.locator('#navbar-profile').evaluate(element => {
      const style = getComputedStyle(element);
      return {background: style.backgroundColor, blur: style.backdropFilter};
    });
    assert.match(solid.background, /^rgb\(/);
    assert.equal(solid.blur, 'none');
    assert.deepEqual(fallback.errors, []);
    await fallback.context.close();

    if (output) {
      const video = await open({
        viewport: {width: 1280, height: 768},
        recordVideo: {dir: output, size: {width: 1280, height: 768}},
      });
      const p = video.page;
      const recording = p.video();
      for (const [selector, pause] of [
        ['#theme-toggle', 750],
        ['[aria-controls="navbar-notifications"]', 850],
        ['[aria-controls="navbar-notifications"]', 270],
        ['#theme-toggle', 750],
        ['[aria-controls="navbar-profile"]', 850],
        ['[aria-controls="navbar-profile"]', 400],
      ]) {
        await p.locator(selector).click();
        await p.waitForTimeout(pause);
      }
      await video.context.close();
      await recording.saveAs(path.join(output, 'motion-navbar.webm'));
      await recording.delete();
    }
    console.log('Motion: desktop, mobile 360 px, teclado, persistencia, cliques consecutivos e fallbacks OK');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
