import { PIPE_ICONS, pipeIconDataUrl } from '../model/icons';

export interface PipesMenuItem {
  id: string;
  label: string;
  description?: string;
  /** Icon body, see `PIPE_ICONS`. */
  icon?: string | null;
  /** CSS colour of the icon; defaults to the muted text colour. */
  iconColor?: string | null;
  danger?: boolean;
  /** Non-interactive group header inside the list. */
  section?: boolean;
}

export interface MenuChromeOptions {
  items: readonly PipesMenuItem[];
  selected: string | readonly string[] | null;
  searchable: boolean;
  title: string | null;
  emptyText: string;
  noMatchesText: string;
  searchPlaceholder: string;
  onPick: (item: PipesMenuItem) => void;
}

export interface TimeChromeOptions {
  value: string | null;
  minuteStep: number;
  clearLabel: string;
  hoursLabel: string;
  minutesLabel: string;
  onChange: (value: string | null) => void;
}

export interface TextChromeOptions {
  title: string;
  hint: string | null;
  placeholder: string;
  value: string;
  readonly: boolean;
  saveLabel: string;
  cancelLabel: string;
  closeLabel: string;
  onSave: (value: string) => void;
  onCancel: () => void;
}

const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Parse `HH:mm`; anything else yields nothing. */
export function parsePipeTime(value: string | null | undefined): { hour: number; minute: number } | null {
  const match = TIME_PATTERN.exec((value ?? '').trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function iconMask(body: string): string {
  return `url("${pipeIconDataUrl(body, '#000')}")`;
}

function selectedSet(value: string | readonly string[] | null): Set<string> {
  if (value == null) return new Set();
  return new Set(typeof value === 'string' ? [value] : value);
}

export function mountMenu(options: MenuChromeOptions): HTMLElement {
  const root = document.createElement('div');
  root.className = 'ap-menu';
  root.setAttribute('role', 'menu');

  if (options.title) {
    const title = document.createElement('div');
    title.className = 'ap-menu__title';
    title.textContent = options.title;
    root.append(title);
  }

  const list = document.createElement('div');
  list.className = 'ap-menu__list';
  const empty = document.createElement('div');
  empty.className = 'ap-menu__empty';
  empty.hidden = true;
  list.append(empty);

  const chosen = selectedSet(options.selected);
  const rows: Array<{ item: PipesMenuItem; el: HTMLElement }> = [];

  for (const item of options.items) {
    if (item.section) {
      const section = document.createElement('div');
      section.className = 'ap-menu__section';
      section.setAttribute('role', 'presentation');
      section.textContent = item.label;
      list.append(section);
      rows.push({ item, el: section });
      continue;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ap-menu__item';
    button.setAttribute('role', 'menuitem');
    if (chosen.has(item.id)) button.classList.add('is-selected');
    if (item.danger) button.classList.add('is-danger');

    if (item.icon) {
      const icon = document.createElement('span');
      icon.className = 'ap-menu__icon';
      icon.style.setProperty('--ap-icon', iconMask(item.icon));
      if (item.iconColor) icon.style.color = item.iconColor;
      button.append(icon);
    }

    const text = document.createElement('span');
    text.className = 'ap-menu__text';
    const label = document.createElement('span');
    label.className = 'ap-menu__label';
    label.textContent = item.label;
    text.append(label);
    if (item.description) {
      const description = document.createElement('span');
      description.className = 'ap-menu__description';
      description.textContent = item.description;
      text.append(description);
    }
    button.append(text);

    if (chosen.has(item.id)) {
      const check = document.createElement('span');
      check.className = 'ap-menu__check';
      check.style.setProperty('--ap-icon', iconMask(PIPE_ICONS.check));
      button.append(check);
    }

    button.addEventListener('click', () => options.onPick(item));
    list.append(button);
    rows.push({ item, el: button });
  }

  const applyFilter = (query: string): void => {
    const needle = query.trim().toLowerCase();
    let visible = 0;
    for (const row of rows) {
      const match =
        !needle ||
        row.item.section ||
        row.item.label.toLowerCase().includes(needle) ||
        row.item.id.toLowerCase().includes(needle) ||
        (row.item.description ?? '').toLowerCase().includes(needle);
      row.el.hidden = !match;
      if (match && !row.item.section) visible += 1;
    }
    empty.hidden = visible > 0;
    empty.textContent = needle ? options.noMatchesText : options.emptyText;
  };

  if (options.searchable) {
    const search = document.createElement('input');
    search.className = 'ap-menu__search';
    search.type = 'text';
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.placeholder = options.searchPlaceholder;
    search.addEventListener('input', () => applyFilter(search.value));
    search.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      const first = rows.find((row) => !row.item.section && !row.el.hidden);
      if (first) options.onPick(first.item);
    });
    root.append(search);
    queueMicrotask(() => search.focus({ preventScroll: true }));
  }

  applyFilter('');
  root.append(list);
  return root;
}

export function mountTimePicker(options: TimeChromeOptions): HTMLElement {
  const parsed = parsePipeTime(options.value);
  let hour: number | null = parsed?.hour ?? null;
  let minute: number | null = parsed?.minute ?? null;
  const step = Math.min(30, Math.max(1, Math.round(options.minuteStep)));
  const minutes: number[] = [];
  for (let m = 0; m < 60; m += step) minutes.push(m);

  const root = document.createElement('div');
  root.className = 'ap-time';

  const head = document.createElement('div');
  head.className = 'ap-time__head';
  const value = document.createElement('span');
  value.className = 'ap-time__value';
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'ap-time__clear';
  clear.textContent = options.clearLabel;
  head.append(value, clear);

  const paint = (): void => {
    value.textContent = `${hour === null ? '--' : pad(hour)}:${minute === null ? '--' : pad(minute)}`;
    value.classList.toggle('is-empty', hour === null);
    clear.disabled = hour === null && minute === null;
    root.querySelectorAll<HTMLButtonElement>('[data-hour]').forEach((button) => {
      button.classList.toggle('is-selected', Number(button.dataset['hour']) === hour);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-minute]').forEach((button) => {
      button.classList.toggle('is-selected', Number(button.dataset['minute']) === minute);
    });
  };

  const emit = (): void => {
    paint();
    if (hour === null || minute === null) return;
    options.onChange(`${pad(hour)}:${pad(minute)}`);
  };

  clear.addEventListener('click', () => {
    hour = null;
    minute = null;
    paint();
    options.onChange(null);
  });

  const hoursCaption = document.createElement('div');
  hoursCaption.className = 'ap-time__caption';
  hoursCaption.textContent = options.hoursLabel;
  const hours = document.createElement('div');
  hours.className = 'ap-time__grid';
  for (let h = 0; h < 24; h += 1) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'ap-time__cell';
    cell.dataset['hour'] = String(h);
    cell.textContent = pad(h);
    cell.addEventListener('click', () => {
      hour = h;
      if (minute === null) minute = 0;
      emit();
    });
    hours.append(cell);
  }

  const minutesCaption = document.createElement('div');
  minutesCaption.className = 'ap-time__caption';
  minutesCaption.textContent = options.minutesLabel;
  const minuteGrid = document.createElement('div');
  minuteGrid.className = 'ap-time__grid';
  for (const m of minutes) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'ap-time__cell';
    cell.dataset['minute'] = String(m);
    cell.textContent = pad(m);
    cell.addEventListener('click', () => {
      minute = m;
      emit();
    });
    minuteGrid.append(cell);
  }

  root.append(head, hoursCaption, hours, minutesCaption, minuteGrid);
  paint();
  return root;
}

export function mountTextDialog(options: TextChromeOptions): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = 'ap-dialog-backdrop';

  const dialog = document.createElement('div');
  dialog.className = 'ap-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', options.title);

  const head = document.createElement('div');
  head.className = 'ap-dialog__head';
  const title = document.createElement('h3');
  title.className = 'ap-dialog__title';
  title.textContent = options.title;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'ap-dialog__close';
  close.setAttribute('aria-label', options.closeLabel);
  close.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  close.addEventListener('click', () => options.onCancel());
  head.append(title, close);

  const area = document.createElement('textarea');
  area.className = 'ap-dialog__area';
  area.placeholder = options.placeholder;
  area.readOnly = options.readonly;
  area.value = options.value;

  const foot = document.createElement('div');
  foot.className = 'ap-dialog__foot';
  const count = document.createElement('span');
  count.className = 'ap-dialog__count';
  const paintCount = (): void => {
    count.textContent = String(area.value.length);
  };
  area.addEventListener('input', paintCount);
  paintCount();
  foot.append(count);

  const submit = (): void => {
    if (options.readonly) options.onCancel();
    else options.onSave(area.value);
  };

  if (options.readonly) {
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'ap-btn ap-btn--primary';
    done.textContent = options.closeLabel;
    done.addEventListener('click', () => options.onCancel());
    foot.append(done);
  } else {
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'ap-btn';
    cancel.textContent = options.cancelLabel;
    cancel.addEventListener('click', () => options.onCancel());
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'ap-btn ap-btn--primary';
    save.textContent = options.saveLabel;
    save.addEventListener('click', submit);
    foot.append(cancel, save);
  }

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      options.onCancel();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  });

  backdrop.addEventListener('pointerdown', (event) => {
    if (event.target === backdrop) options.onCancel();
  });

  dialog.append(head);
  if (options.hint) {
    const hint = document.createElement('p');
    hint.className = 'ap-dialog__hint';
    hint.textContent = options.hint;
    dialog.append(hint);
  }
  dialog.append(area, foot);
  backdrop.append(dialog);
  queueMicrotask(() => {
    area.focus({ preventScroll: true });
    area.setSelectionRange(area.value.length, area.value.length);
  });
  return backdrop;
}
