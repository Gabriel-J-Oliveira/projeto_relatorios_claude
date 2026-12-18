const SELECTOR = 'select:not([multiple]):not([data-native-select])';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
let municipalityCatalog = [];
let internationalSearch = null;

export function setMunicipalitySearchCatalog(places, search=null) {
  internationalSearch=search;
  municipalityCatalog = (places || []).map(place => {
    const label = typeof place === 'string' ? place : place.label || `${place.city} - ${place.uf}`;
    const locality = typeof place === 'string' ? '' : place.locality === 'capital' ? 'Capital' : place.locality === 'interior' ? 'Interior' : '';
    return { value: label, text: label, locality, normalized: label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR') };
  });
}

export function installReportLiquidEffects(root, {scopeSelector = null} = {}) {
  if (!root || root.dataset.liquidEffectsInstalled) return;
  root.dataset.liquidEffectsInstalled = 'true';

  const instances = new Map();
  const datePickers = new Map();
  const selections = new Map();
  let datePickerId = 0;
  const scopes = () => scopeSelector ? [...root.querySelectorAll(scopeSelector)] : [root];
  const inScope = node => !scopeSelector ? root.contains(node) : scopes().some(scope => scope === node || scope.contains(node));
  const motionAllowed = () => !matchMedia(REDUCED_MOTION).matches && window.gsap;
  const sourceFor = (select) => select.closest('.living-shell') || select.closest('.report-create') || select.closest('.office');

  function syncSurfaceTokens(control, surface) {
    const source = sourceFor(control);
    if (!source) return;
    const style = getComputedStyle(source);
    const value = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
    const living = source.classList.contains('living-shell');
    const office = source.classList.contains('office');
    const token = (livingName, createName, officeName) => value(living ? livingName : office ? officeName : createName, '#667085');
    surface.style.setProperty('--liquid-menu-bg', token('--lv-paper-bright', '--create-raised', '--surface'));
    surface.style.setProperty('--liquid-menu-ink', token('--lv-ink', '--create-ink', '--text'));
    surface.style.setProperty('--liquid-menu-dim', token('--lv-muted', '--create-dim', '--muted'));
    surface.style.setProperty('--liquid-menu-line', token('--lv-rule', '--create-line', '--line'));
    surface.style.setProperty('--liquid-menu-accent', token('--lv-violet', '--create-accent', '--accent'));
    surface.classList.toggle('report-liquid-dropdown--living', living);
    surface.classList.toggle('report-liquid-dropdown--office', office);
    surface.classList.toggle('report-liquid-calendar--living', living);
  }

  function mountSelect(select) {
    if (instances.has(select) || select.tomselect || !window.TomSelect) return;
    const municipalitySearch = select.hasAttribute('data-municipality-search');
    const instance = new window.TomSelect(select, {
      create: false,
      maxOptions: 100,
      closeAfterSelect: true,
      dropdownParent: select.closest('dialog .fs-entry') ? null : 'body',
      dropdownClass: 'ts-dropdown report-liquid-dropdown',
      ...(municipalitySearch ? {
        loadThrottle: 100,
        hideSelected: true,
        shouldLoad(query) {
          return query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().length >= 3;
        },
        load(query, callback) {
          const term = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
          if (term.length < 3) return callback();
          const local=municipalityCatalog.filter(place => place.normalized.includes(term)).slice(0, 70);
          if(!internationalSearch)return callback(local);
          internationalSearch(query).then(cities=>callback(local.concat(cities.map(city=>({
            value:'international:'+city.id,text:city.label,locality:'Internacional',
          }))))).catch(()=>callback(local));
        },
        render: {
          option(item, escape) { return '<div class="municipality-option"><span>' + escape(item.text) + '</span>' + (item.locality ? '<small>' + escape(item.locality) + '</small>' : '') + '</div>'; },
          item(item, escape) { return '<div>' + escape(item.text) + '</div>'; }
        }
      } : {}),
      onDropdownOpen(dropdown) {
        syncSurfaceTokens(select, dropdown);
        select.closest('.create-expense-control-shell,.living-blank,.office .fs-grid label')?.classList.add('liquid-control-open');
        window.gsap?.killTweensOf(dropdown);
        if (motionAllowed()) {
          window.gsap.fromTo(dropdown,
            { opacity: 0, y: -7, scale: 0.985, transformOrigin: 'top center' },
            { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: 'power2.out', overwrite: true });
        } else {
          dropdown.style.opacity = '1';
          dropdown.style.visibility = 'visible';
          dropdown.style.transform = 'none';
        }
      },
      onDropdownClose(dropdown) {
        select.closest('.create-expense-control-shell,.living-blank,.office .fs-grid label')?.classList.remove('liquid-control-open');
        window.gsap?.killTweensOf(dropdown);
        if (motionAllowed()) {
          dropdown.style.display = 'block';
          window.gsap.to(dropdown, {
            autoAlpha: 0, y: -4, scale: 0.99, duration: 0.13, ease: 'power1.in', overwrite: true,
            onComplete: () => { dropdown.style.display = 'none'; }
          });
        }
      },
      onType(query) {
        if (municipalitySearch && query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().length < 3) {
          this.clearOptions();
        }
      }
    });
    instances.set(select, { instance, signature: optionSignature(select) });
  }

  function optionSignature(select) {
    return [...select.options]
      .map(option => `${option.value}\u0000${option.textContent}\u0000${option.disabled}`)
      .sort()
      .join('\u0001');
  }

  function mountDatePicker(input) {
    if (datePickers.has(input) || input._flatpickr || !window.flatpickr) return;
    const restoreFocus = document.activeElement === input || input.dataset.liquidFocusPending === 'true';
    let manualISO = null;
    const picker = window.flatpickr(input, {
      ...(input.closest('dialog .fs-entry') ? {appendTo:input.closest('dialog')} : {}),
      altInput: true,
      altFormat: 'd/m/Y',
      dateFormat: 'Y-m-d',
      ariaDateFormat: 'd/m/Y',
      allowInput: true,
      clickOpens: true,
      disableMobile: true,
      animate: false,
      locale: window.flatpickr.l10ns?.pt || 'pt',
      maxDate: input.max || undefined,
      onReady(_selectedDates, _dateStr, instance) {
        const calendar = instance.calendarContainer;
        calendar.classList.add('report-liquid-calendar');
        calendar.id = `report-date-picker-${window.crypto?.randomUUID?.() || ++datePickerId}`;
        calendar.setAttribute('role', 'dialog');
        syncSurfaceTokens(input, calendar);
        if (instance.altInput) {
          instance.altInput.dataset.liquidDateAlt = input.name || input.dataset.expenseField || input.dataset.kmField || 'date';
          instance.altInput.autocomplete = 'off';
          instance.altInput.spellcheck = false;
          instance.altInput.inputMode = 'numeric';
          instance.altInput.placeholder = 'dd/mm/aaaa';
          const label = input.getAttribute('aria-label')
            || input.closest('.create-expense-field')?.querySelector('.create-expense-label')?.textContent.trim()
            || input.closest('.living-date-line label')?.querySelector('span')?.textContent.trim();
          if (label) {
            instance.altInput.setAttribute('aria-label', label);
            calendar.setAttribute('aria-label', `Selecione a data: ${label}`);
          } else {
            calendar.setAttribute('aria-label', 'Selecione uma data');
          }
          instance.altInput.setAttribute('aria-haspopup', 'dialog');
          instance.altInput.setAttribute('aria-controls', calendar.id);
          instance.altInput.setAttribute('aria-expanded', 'false');
          instance.altInput.required = input.required;
          instance.altInput.addEventListener('input', () => {
            const text = instance.altInput.value.trim();
            if (!text) {
              manualISO = null;
              instance.clear(true);
              return;
            }
            const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
            if (!match) {
              manualISO = null;
              if (instance.input.value) {
                instance.input.value = '';
                instance.input.dispatchEvent(new Event('input', { bubbles: true }));
              }
              return;
            }
            const [, day, month, year] = match.map(Number);
            const parsed = new Date(0);
            parsed.setFullYear(year, month - 1, day);
            parsed.setHours(12, 0, 0, 0);
            if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
              manualISO = null;
              if (instance.input.value) {
                instance.input.value = '';
                instance.input.dispatchEvent(new Event('input', { bubbles: true }));
              }
              return;
            }
            if (instance.formatDate(parsed, 'd/m/Y') !== text) return;
            manualISO = instance.formatDate(parsed, 'Y-m-d');
            if (!input.max || manualISO <= input.max) {
              instance.setDate(text, true, 'd/m/Y');
            } else {
              instance.input.value = manualISO;
              instance.input.dispatchEvent(new Event('input', { bubbles: true }));
            }
          });
        }
        if (restoreFocus) requestAnimationFrame(() => {
          instance.altInput?.focus({ preventScroll: true });
          delete input.dataset.liquidFocusPending;
        });
      },
      onOpen(_selectedDates, _dateStr, instance) {
        const calendar = instance.calendarContainer;
        instance.altInput?.setAttribute('aria-expanded', 'true');
        const surface = instance.altInput?.closest('.create-expense-control-shell,.living-date-line label,.office .fs-grid label');
        surface?.classList.add('liquid-date-open');
        syncSurfaceTokens(input, calendar);
        window.gsap?.killTweensOf(calendar);
        calendar.style.display = '';
        calendar.style.visibility = '';
        calendar.style.pointerEvents = '';
        if (motionAllowed()) {
          window.gsap.fromTo(calendar,
            { opacity: 0, y: -8, scale: 0.985, transformOrigin: 'top center' },
            { opacity: 1, y: 0, scale: 1, duration: 0.2, ease: 'power2.out', overwrite: true });
        }
      },
      onClose(_selectedDates, _dateStr, instance) {
        const calendar = instance.calendarContainer;
        instance.altInput?.setAttribute('aria-expanded', 'false');
        instance.altInput?.closest('.create-expense-control-shell,.living-date-line label,.office .fs-grid label')?.classList.remove('liquid-date-open');
        if (manualISO) queueMicrotask(() => {
          instance.input.value = manualISO;
          instance.input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        window.gsap?.killTweensOf(calendar);
        if (motionAllowed()) {
          calendar.style.display = 'block';
          calendar.style.visibility = 'visible';
          calendar.style.pointerEvents = 'none';
          window.gsap.to(calendar, {
            opacity: 0, y: -5, scale: 0.99, duration: 0.15, ease: 'power1.in', overwrite: true,
            onComplete: () => {
              calendar.style.removeProperty('display');
              calendar.style.removeProperty('visibility');
              calendar.style.removeProperty('pointer-events');
              calendar.style.removeProperty('opacity');
              calendar.style.removeProperty('transform');
            }
          });
        }
      },
      onChange(_selectedDates, _dateStr, instance) {
        manualISO = null;
        instance.input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    datePickers.set(input, picker);
  }

  function animateSelectionGroups() {
    const groups = root.querySelectorAll('.create-refund-field .create-segmented,.living-refund-switch');
    groups.forEach((group, index) => {
      const selected = group.matches('.living-refund-switch')
        ? group.querySelector('[aria-pressed="true"]')
        : group.querySelector('input[type="radio"]:checked + span');
      if (!selected) return;
      const key = `${group.className}:${index}`;
      const value = group.matches('.living-refund-switch')
        ? selected.dataset.value
        : group.querySelector('input[type="radio"]:checked')?.value;
      const previous = selections.get(key);
      selections.set(key, value);
      if (previous === undefined || previous === value || !motionAllowed()) return;
      window.gsap.fromTo(selected,
        { y: 3, scale: 0.985, filter: 'brightness(1.06)' },
        { y: 0, scale: 1, filter: 'brightness(1)', duration: 0.22, ease: 'power2.out', overwrite: true, clearProps: 'transform,filter' });
    });
  }

  function scan() {
    const activeScopes=scopes();
    for (const [select, record] of instances) {
      if (!activeScopes.some(scope=>scope===select||scope.contains(select))) {
        record.instance.destroy();
        instances.delete(select);
      } else if (record.signature !== optionSignature(select)) {
        record.instance.sync();
        record.instance.refreshOptions(false);
        record.signature = optionSignature(select);
      }
    }
    for (const [input, picker] of datePickers) {
      if (!activeScopes.some(scope=>scope===input||scope.contains(input))) {
        picker.destroy();
        datePickers.delete(input);
      }
    }
    activeScopes.forEach(scope=>{
      if(scope.matches?.(SELECTOR))mountSelect(scope);
      scope.querySelectorAll(SELECTOR).forEach(mountSelect);
      scope.querySelectorAll('input[type="date"]').forEach(mountDatePicker);
    });
    animateSelectionGroups();
  }

  root.addEventListener('focusin', (event) => {
    if(!inScope(event.target))return;
    const control = event.target.closest('input[data-liquid-date-alt],input[type="date"]');
    if (!control) return;
    const surface = control.closest('.create-expense-control-shell,.living-date-line label,.office .fs-grid label');
    surface?.classList.add('liquid-date-open');
    if (surface && motionAllowed()) window.gsap.fromTo(surface,
      { y: 1, scale: 0.995 },
      { y: 0, scale: 1, duration: 0.16, ease: 'power2.out', overwrite: true, clearProps: 'transform' });
  });
  root.addEventListener('focusout', (event) => {
    if(!inScope(event.target))return;
    const control = event.target.closest('input[data-liquid-date-alt],input[type="date"]');
    if (!control) return;
    control.closest('.create-expense-control-shell,.living-date-line label,.office .fs-grid label')?.classList.remove('liquid-date-open');
  });
  root.addEventListener('change', (event) => {
    if(!inScope(event.target))return;
    if (event.target.matches('.create-refund-field input[type="radio"]')) animateSelectionGroups();
  });

  const observer = new MutationObserver(scan);
  observer.observe(root, { childList: true, subtree: true });
  scan();
}
