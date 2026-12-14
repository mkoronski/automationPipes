/** Injected once. The published bundle does not require a separate CSS import. */
export const PIPES_STYLES = `
.ap-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.ap-root {
  position: absolute;
  inset: 0;
  font-family: inherit;
  color: var(--ap-text);
}

.ap-canvas {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  animation: ap-canvas-in 0.35s ease-out;
}

.ap-pop {
  position: absolute;
  z-index: 20;
}

.ap-pop--up {
  transform: translateY(-100%);
}

.ap-pop__body {
  transform-origin: top left;
  animation: ap-pop-in 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.ap-pop--up .ap-pop__body {
  transform-origin: bottom left;
}

.ap-rename {
  position: absolute;
  z-index: 20;
  box-sizing: border-box;
  padding: 0 6px;
  border-radius: 7px;
  border: 1px solid var(--ap-accent);
  background: var(--ap-surface);
  color: var(--ap-text);
  font-family: inherit;
  font-weight: 600;
  outline: none;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ap-accent) 18%, transparent);
}

.ap-rename::placeholder {
  color: var(--ap-text-faint);
  font-weight: 500;
}

.ap-menu {
  display: flex;
  flex-direction: column;
  padding: 5px;
  border-radius: 12px;
  background: var(--ap-surface);
  border: 1px solid var(--ap-border);
  box-shadow: 0 10px 30px -8px var(--ap-shadow-strong), 0 2px 6px var(--ap-shadow-soft);
  color: var(--ap-text);
  font-size: 13px;
  line-height: 1.3;
}

.ap-menu__title {
  padding: 6px 9px 5px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ap-text-faint);
}

.ap-menu__section {
  padding: 8px 9px 3px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ap-text-faint);
}

.ap-menu__section:not(:first-child) {
  margin-top: 4px;
  border-top: 1px solid var(--ap-border);
  padding-top: 10px;
}

.ap-menu__search {
  margin: 2px 2px 5px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--ap-border);
  background: var(--ap-field);
  color: var(--ap-text);
  font: inherit;
  outline: none;
}

.ap-menu__search::placeholder {
  color: var(--ap-text-faint);
}

.ap-menu__search:focus {
  border-color: var(--ap-accent);
}

.ap-menu__list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 296px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--ap-border) transparent;
}

.ap-menu__item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 7px 9px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.ap-menu__item:hover,
.ap-menu__item:focus-visible {
  background: var(--ap-field);
  outline: none;
}

.ap-menu__item.is-selected .ap-menu__label {
  font-weight: 600;
}

.ap-menu__item.is-danger {
  color: var(--ap-danger);
}

.ap-menu__item.is-danger:hover,
.ap-menu__item.is-danger:focus-visible {
  background: color-mix(in srgb, var(--ap-danger) 12%, transparent);
}

.ap-menu__icon,
.ap-menu__check {
  flex: none;
  width: 16px;
  height: 16px;
  background: currentColor;
  -webkit-mask: var(--ap-icon) center / contain no-repeat;
  mask: var(--ap-icon) center / contain no-repeat;
}

.ap-menu__icon {
  color: var(--ap-text-muted);
}

.ap-menu__check {
  width: 14px;
  height: 14px;
  color: var(--ap-success);
}

.ap-menu__text {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
}

.ap-menu__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ap-menu__description {
  font-size: 11px;
  color: var(--ap-text-muted);
}

.ap-menu__empty {
  padding: 10px 9px;
  color: var(--ap-text-muted);
  font-size: 12px;
}

.ap-time {
  width: 244px;
  padding: 12px;
  border-radius: 14px;
  background: var(--ap-surface);
  border: 1px solid var(--ap-border);
  box-shadow: 0 10px 30px -8px var(--ap-shadow-strong), 0 2px 6px var(--ap-shadow-soft);
  color: var(--ap-text);
  font-size: 12px;
}

.ap-time__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}

.ap-time__value {
  font-size: 22px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.ap-time__value.is-empty {
  color: var(--ap-text-faint);
}

.ap-time__clear {
  padding: 4px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ap-text-muted);
  font: inherit;
  cursor: pointer;
}

.ap-time__clear:hover:not(:disabled) {
  background: var(--ap-field);
  color: var(--ap-text);
}

.ap-time__clear:disabled {
  opacity: 0.4;
  cursor: default;
}

.ap-time__caption {
  margin: 8px 0 5px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ap-text-faint);
}

.ap-time__grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 4px;
}

.ap-time__cell {
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: var(--ap-field);
  color: var(--ap-text);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.ap-time__cell:hover {
  background: color-mix(in srgb, var(--ap-accent) 16%, var(--ap-field));
}

.ap-time__cell.is-selected {
  background: var(--ap-success);
  color: var(--ap-on-color);
  font-weight: 600;
}

.ap-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(2px);
  animation: ap-backdrop-in 0.16s ease-out;
}

.ap-dialog {
  display: flex;
  flex-direction: column;
  width: min(680px, 100%);
  max-height: min(720px, 100%);
  padding: 20px;
  border-radius: 18px;
  background: var(--ap-surface);
  border: 1px solid var(--ap-border);
  box-shadow: 0 24px 60px -12px rgba(0, 0, 0, 0.35);
  color: var(--ap-text);
  animation: ap-dialog-in 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.ap-dialog__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ap-dialog__title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.ap-dialog__close {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--ap-text-muted);
  cursor: pointer;
}

.ap-dialog__close:hover {
  background: var(--ap-field);
  color: var(--ap-text);
}

.ap-dialog__hint {
  margin: 6px 0 0;
  font-size: 12.5px;
  color: var(--ap-text-muted);
}

.ap-dialog__area {
  flex: 1;
  min-height: 260px;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--ap-border);
  background: var(--ap-field);
  color: var(--ap-text);
  font: inherit;
  font-size: 14px;
  line-height: 1.55;
  resize: vertical;
  outline: none;
}

.ap-dialog__area::placeholder {
  color: var(--ap-text-faint);
}

.ap-dialog__area:focus {
  border-color: var(--ap-success);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ap-success) 18%, transparent);
}

.ap-dialog__foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}

.ap-dialog__count {
  flex: 1;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--ap-text-faint);
}

.ap-btn {
  padding: 8px 16px;
  border-radius: 10px;
  border: 1px solid var(--ap-border);
  background: transparent;
  color: var(--ap-text);
  font: inherit;
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
}

.ap-btn:hover {
  background: var(--ap-field);
}

.ap-btn--primary {
  border-color: var(--ap-success);
  background: var(--ap-success);
  color: var(--ap-on-color);
}

.ap-btn--primary:hover {
  filter: brightness(1.06);
}

@keyframes ap-pop-in {
  from { opacity: 0; transform: translateY(-4px) scale(0.97); }
}

@keyframes ap-canvas-in {
  from { opacity: 0; }
}

@keyframes ap-backdrop-in {
  from { opacity: 0; }
}

@keyframes ap-dialog-in {
  from { opacity: 0; transform: translateY(10px) scale(0.97); }
}

@media (prefers-reduced-motion: reduce) {
  .ap-canvas,
  .ap-pop__body,
  .ap-dialog-backdrop,
  .ap-dialog {
    animation: none;
  }
}
`;

const STYLE_ID = 'automationpipes-styles';

export function ensurePipesStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = PIPES_STYLES;
  document.head.append(el);
}
