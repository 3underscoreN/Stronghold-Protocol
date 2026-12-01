// Settings → 界面主题. The same dialog on the title, in the lobby and in a match (ui/settings.js).
// Import stays on this device. Switching calls selectTheme, which paints immediately. 更换主题 opens the official theme
// screen (screens/themeScreen.js, §37.404), whose 设置主题 applies a theme the same way (uiTheme.js applyThemeChoice).

import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html, Button, MicroLabel, confirmDialog } from './components.js';
import { t } from '../../../shared/i18n.js';
import { THEME_LIMITS } from '../../../shared/uiTheme.js';
import {
  BUILTIN_ID, applyThemeChoice, bootUiThemes, deleteTheme, importThemeFiles, importThemeZip, themeCards, themeStatus,
} from '../uiTheme.js';
import { openThemeScreen } from '../screens/themeScreen.js';
import { packFailText } from './themeImport.js';
import { fetchServerThemeCatalog, importServerThemePack } from './themeServer.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

function fileFailText(code) {
  switch (code) {
    case 'bad-path': return t('路径不允许');
    case 'bad-type': return t('不是允许的图片或音频');
    case 'image-too-big':
    case 'file-too-big': return t('图片过大');
    case 'image-dim': return t('图片尺寸过大');
    case 'not-image': return t('不是图片');
    case 'audio-too-big': return t('音频过大');
    case 'missing': return t('缺少文件');
    case 'bad-slice': return t('切图参数无效');
    case 'bad-close': return t('关闭按钮位置无效');
    case 'bad-color': return t('颜色无效');
    case 'bad-token': return t('界面变量无效');
    case 'bad-voice': return t('语音文件无效');
    default: return t('无法使用这个文件');
  }
}

function flat(report, key) {
  const bag = report?.[key];
  if (!bag) return [];
  if (Array.isArray(bag)) return bag;
  const out = [];
  for (const value of Object.values(bag)) {
    if (Array.isArray(value)) out.push(...value);
  }
  return out;
}

function line(items) {
  return items.length ? items.join('、') : t('无');
}

/**
 * @param {{ activeId?: string, onOpenScreen?: (() => void) | null }} props `activeId` empty means the built-in terminal.
 *   onOpenScreen: 更换主题 — the settings dialog closes itself, then opens the theme screen (§37.404); without it the
 *   button opens the screen over whatever is open.
 */
export function ThemeSection({ activeId = '', onOpenScreen = null }) {
  const zipRef = useRef(null);
  const dirRef = useRef(null);
  const [cards, setCards] = useState(() => themeCards());
  const [report, setReport] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [serverThemes, setServerThemes] = useState({ loading: true, failed: false, themes: [] });
  const refresh = () => setCards(themeCards());

  useEffect(() => {
    let live = true;
    fetchServerThemeCatalog().then((themes) => {
      if (live) setServerThemes({ loading: false, failed: false, themes });
    }, () => {
      if (live) setServerThemes({ loading: false, failed: true, themes: [] });
    });
    bootUiThemes().then(() => {
      if (!live) return;
      refresh();
      const status = themeStatus();
      if (status.notice === 'broken') setNotice('broken');
      else if (status.notice === 'session') setNotice('session');
    }, () => { if (live) setNotice('session'); });
    return () => { live = false; };
  }, []);

  const show = (result) => {
    refresh();
    if (!result) return;
    if (!result.ok) {
      setReport({ fail: packFailText(result.code) });
      return;
    }
    setReport(result.report);
    if (result.notice === 'session') setNotice('session');
  };

  const onZip = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { show(await importThemeZip(file)); } finally { setBusy(false); }
  };
  const onDir = async (e) => {
    const list = e.target.files;
    e.target.value = '';
    if (!list || !list.length) return;
    setBusy(true);
    try { show(await importThemeFiles(list)); } finally { setBusy(false); }
  };
  const onServerTheme = async (entry) => {
    setBusy(true);
    try {
      show(await importServerThemePack(entry));
    } catch (e) {
      setReport({ fail: e?.code === 'too-big' ? t('主题包太大') : t('无法导入服务器主题包，请稍后重试。') });
    } finally { setBusy(false); }
  };
  const useTheme = async (id) => {
    setBusy(true);
    try {
      const done = await applyThemeChoice(id);
      if (!done.ok) {
        if (done.broken) setNotice('broken');
        refresh();
        return;
      }
      // A broken banner from an earlier attempt no longer applies once a selection resolves (a 'session' storage
      // warning is not a theme failure and stays).
      setNotice((n) => (n === 'broken' ? null : n));
      refresh();
    } finally { setBusy(false); }
  };
  const remove = async (card) => {
    const ok = await confirmDialog({
      title: t('删除'),
      text: t('删除主题「{name}」？只从这台设备移除。', { name: card.name }),
      okText: t('删除'),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try { await deleteTheme(card.id); refresh(); } finally { setBusy(false); }
  };

  const usingBuiltin = !activeId;
  return html`<section class="theme-page" aria-labelledby="theme-page-title" data-testid="ui-theme-page">
    <div class="set-keys__head">
      <span class="set-row__label" id="theme-page-title">${t('界面主题')}<${MicroLabel}>UI THEME<//></span>
      <span class="theme-page__actions">
        <${Button} variant="secondary" size="sm" icon="image" onClick=${() => (onOpenScreen ? onOpenScreen() : openThemeScreen())}
          data-testid="theme-screen-settings">${t('更换主题')}<//>
        <${Button} variant="ghost" size="sm" disabled=${busy} onClick=${() => zipRef.current?.click()}>${t('导入主题包')}<//>
        <${Button} variant="ghost" size="sm" disabled=${busy} onClick=${() => dirRef.current?.click()}>${t('导入文件夹')}<//>
      </span>
    </div>
    <input ref=${zipRef} type="file" accept=".zip,application/zip" class="theme-file" data-testid="theme-import-zip" onChange=${onZip} />
    <input ref=${dirRef} type="file" class="theme-file" data-testid="theme-import-dir" webkitdirectory=${true} multiple=${true} onChange=${onDir} />
    <p class="set-hint">${t('主题包只保存在这台设备的浏览器里，不会上传，其他玩家看不到，也不改变对局。')}</p>
    ${notice === 'session' ? html`<p class="set-keys__note is-warn" role="status">${t('浏览器存储不可用，主题只在本次打开期间保留。')}</p>` : null}
    ${notice === 'broken' ? html`<p class="set-keys__note is-warn" role="status">${t('这个主题已损坏，已回到卫戍协议终端。')}</p>` : null}
    <div class="theme-grid">
      <article class=${cx('theme-card', usingBuiltin && 'is-on')} data-theme-id=${BUILTIN_ID}>
        <span class="theme-card__thumb" aria-hidden="true">${[...t('卫戍协议终端')][0]}</span>
        <div class="theme-card__meta">
          <b class="theme-card__name">${t('卫戍协议终端')}</b>
          <span class="theme-card__by">${t('内置')}</span>
        </div>
        <div class="theme-card__actions">
          ${usingBuiltin
            ? html`<span class="theme-card__using">${t('使用中')}</span>`
            : html`<${Button} variant="secondary" size="sm" onClick=${() => useTheme('')}>${t('使用')}<//>`}
        </div>
      </article>
      ${cards.map((card) => {
        const on = activeId === card.id;
        const title = card.official ? t(card.name) : card.name;
        return html`<article key=${card.official ? `official:${card.id}` : card.id} class=${cx('theme-card', on && 'is-on', card.official && 'is-official')} data-theme-id=${card.id} data-official=${card.official ? '1' : '0'}>
          ${card.thumbnailUrl
            ? html`<img class="theme-card__thumb" src=${card.thumbnailUrl} alt="" />`
            : html`<span class="theme-card__thumb" aria-hidden="true">${(title || '?').slice(0, 1)}</span>`}
          <div class="theme-card__meta">
            <b class="theme-card__name">${title}</b>
            ${card.official
              ? html`<span class="theme-card__by theme-card__by--official"><span class="theme-card__mark">${t('官方')}</span>${t(card.description)}</span>`
              : html`<span class="theme-card__by">${t('作者 {author} · {version}', { author: card.author || t('无'), version: card.version || t('无') })}</span>`}
          </div>
          <div class="theme-card__actions">
            ${on
              ? html`<span class="theme-card__using">${t('使用中')}</span>`
              : html`<${Button} variant="secondary" size="sm" disabled=${busy} onClick=${() => useTheme(card.id)}>${t('使用')}<//>`}
            ${card.official && !card.imported ? null : html`<${Button} variant="ghost" size="sm" disabled=${busy} onClick=${() => remove(card)}>${t('删除')}<//>`}
          </div>
        </article>`;
      })}
    </div>
    <section class="theme-server" aria-label=${t('服务器主题')}>
      <div class="set-keys__head">
        <span class="set-row__label">${t('服务器主题')}</span>
      </div>
      ${serverThemes.loading
        ? html`<p class="theme-server__note">${t('加载中')}</p>`
        : serverThemes.failed
          ? html`<p class="theme-server__note is-warn" role="status">${t('无法读取服务器主题列表，请稍后重试。')}</p>`
          : serverThemes.themes.length
            ? html`<div class="theme-server__list">
              ${serverThemes.themes.map((entry) => html`<div class="theme-server__item" key=${entry.filename}>
                <span class="theme-server__name">${entry.label}</span>
                ${entry.size > THEME_LIMITS.pack
                  ? html`<span class="theme-server__note is-warn">${t('主题包太大')}</span>`
                  : html`<${Button} variant="secondary" size="sm" disabled=${busy} onClick=${() => onServerTheme(entry)}
                    data-testid="server-theme-import" data-filename=${entry.filename}>${t('从服务器导入')}<//>`}
              </div>`)}
            </div>`
            : html`<p class="theme-server__note">${t('此服务器没有提供主题包。')}</p>`}
    </section>
    ${report ? html`<div class="theme-report" data-testid="theme-report" role="status">
      ${report.fail ? html`<p>${report.fail}</p>` : html`
        <p>${t('导入完成')}</p>
        <p>${t('已使用：{used}', { used: line(flat(report, 'used')) })}</p>
        <p>${t('未使用：{unused}', { unused: line(flat(report, 'unused')) })}</p>
        <p>${t('已拒绝：{refused}', { refused: line((report.refused || []).map((item) => `${item.path}（${fileFailText(item.code)}）`)) })}</p>
        <p>${t('已忽略：{ignored}', { ignored: line(report.ignored || []) })}</p>`}
    </div>` : null}
  </section>`;
}
