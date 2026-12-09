const PREFIX = 'greenbat-lyrics-studio-v1:';
const SOURCES = new Set(['cloud', 'device', 'original']);
export const MAX_DRAFT_LENGTH = 50000;
export const MAX_PROMPT_IDEAS = 12;
export const MAX_IDEA_LENGTH = 5000;

const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
const titleText = value => text(value, 180).trim();
const withTitle = value => titleText(value) || 'Untitled song';

export function draftKey(ref) {
  const {groupId, source, id} = ref;
  if (typeof groupId !== 'string' || !groupId ||
      !SOURCES.has(source) || typeof id !== 'string' || !id) {
    throw new Error('A draft needs a group and song ID.');
  }
  return JSON.stringify([groupId, source, id]);
}

export function createDraftStore(storage, {now = Date.now} = {}) {
  function load(ref) {
    const key = draftKey(ref);
    const value = storage.getItem(PREFIX + key);
    if (value === null) return null;
    const data = JSON.parse(value);
    if (!data || draftKey(data) !== key || !Number.isSafeInteger(data.revision)
        || data.revision < 1 || typeof data.title !== 'string' || typeof data.lyrics !== 'string'
        || !Number.isFinite(data.updated)) {
      throw new Error('Stored draft could not be read.');
    }
    const promptIdeas = data.promptIdeas === undefined ? [] : data.promptIdeas;
    if (!Array.isArray(promptIdeas) || !promptIdeas.every(value => typeof value === 'string')) {
      throw new Error('Stored prompt ideas could not be read.');
    }
    return {...data, promptIdeas};
  }

  function save(draft) {
    const key = draftKey(draft);
    const before = load(draft);
    if ((before?.revision || 0) !== (draft.revision || 0)) {
      const error = new Error('This draft changed in another tab.');
      error.name = 'DraftConflict';
      throw error;
    }
    const next = {
      groupId: draft.groupId, source: draft.source, id: draft.id,
      title: titleText(draft.title), lyrics: text(draft.lyrics, MAX_DRAFT_LENGTH),
      promptIdeas: (draft.promptIdeas ?? before?.promptIdeas ?? [])
        .slice(0, MAX_PROMPT_IDEAS).map(idea => text(idea, MAX_IDEA_LENGTH)),
      revision: (before?.revision || 0) + 1, updated: now()
    };
    storage.setItem(PREFIX + key, JSON.stringify(next));
    return next;
  }

  function list(groupId) {
    const result = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      try {
        const [ownerGroup, source, id] = JSON.parse(key.slice(PREFIX.length));
        // Uploaded-track drafts from older builds stay intact, but completed
        // library tracks are no longer part of the writing queue.
        if (groupId !== ownerGroup || source !== 'original') continue;
        const draft = load({groupId, source, id});
        if (draft) result.push(draft);
      } catch {
        // A single malformed record must not make the rest of the writing desk unavailable.
        // Leave unreadable bytes untouched; save() also refuses to replace them.
      }
    }
    return result.sort((a, b) => b.updated - a.updated || a.title.localeCompare(b.title));
  }

  function remove(draft) {
    const before = load(draft);
    if (!before || before.revision !== draft.revision) return false;
    storage.removeItem(PREFIX + draftKey(draft));
    return true;
  }

  return {load, save, list, remove};
}

const markupText = value => String(value ?? '').replace(/[&<>"']/g,
  part => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[part]);

export function createLyricsWorkspace({uid}) {
  let dialog;
  let store;
  let initialFocus;
  let context;
  let current = null;
  let creating = false;
  let pending = false;
  let saveError = '';

  const status = () => dialog.querySelector('.lyrics-writing-status');
  function notice(message, error = false) {
    const out = status();
    if (!out) return;
    if (out.textContent !== message) out.textContent = message;
    out.classList.toggle('is-error', error);
  }
  function promptIdeasMarkup() {
    const ideas = current.promptIdeas;
    return `
      <div class="lyrics-ideas-head">
        <div>
          <h3 id="lyricsIdeasTitle">Prompt ideas</h3>
          <p>For this song only.</p>
        </div>
        <button class="btn ghost sm" type="button" data-lyrics="add-idea"${ideas.length >= MAX_PROMPT_IDEAS ? ' disabled' : ''}>+ Add idea</button>
      </div>
      ${ideas.map((_, index) => `
        <div class="lyrics-idea-row">
          <label class="field"><span>Idea ${index + 1}</span>
            <textarea data-idea-field="${index}" rows="3" maxlength="${MAX_IDEA_LENGTH}" placeholder="e.g., Warm Rhodes, muted funk guitar, and a late-night groove…"></textarea>
          </label>
          <div class="lyrics-idea-actions">
            <button class="btn ghost sm" type="button" data-lyrics="copy-idea" data-idea-index="${index}" aria-label="Copy idea ${index + 1}">Copy</button>
            <button class="btn ghost sm" type="button" data-lyrics="remove-idea" data-idea-index="${index}" aria-label="Remove idea ${index + 1}">Remove</button>
          </div>
        </div>`).join('')}`;
  }
  function fillPromptIdeas() {
    dialog.querySelectorAll('[data-idea-field]').forEach(field => {
      field.value = current.promptIdeas[Number(field.dataset.ideaField)];
    });
  }
  function refreshPromptIdeas(focusIndex = -1) {
    const section = dialog.querySelector('.lyrics-ideas');
    if (!section) return;
    section.innerHTML = promptIdeasMarkup();
    fillPromptIdeas();
    (section.querySelector(`[data-idea-field="${focusIndex}"]`) ||
      section.querySelector('[data-lyrics="add-idea"]'))?.focus();
  }
  function editorMarkup() {
    return current ? `
      <section class="lyrics-studio-editor" aria-label="Lyrics draft editor">
        <label class="field"><span>Song title</span>
          <input type="text" maxlength="180" data-draft-field="title" value="${markupText(current.title)}"></label>
        <label class="field lyrics-studio-sheet"><span>Lyrics draft</span>
          <textarea data-draft-field="lyrics" rows="8" maxlength="${MAX_DRAFT_LENGTH}" placeholder="Start with a line, a verse, or a chorus…"></textarea>
        </label>
        <div class="lyrics-studio-controls">
          <button class="btn primary sm" type="button" data-lyrics="copy">Copy lyrics</button>
          <button class="btn ghost sm lyrics-studio-remove" type="button" data-lyrics="delete">Delete draft</button>
        </div>
        <section class="lyrics-ideas" aria-labelledby="lyricsIdeasTitle">${promptIdeasMarkup()}</section>
      </section>` : '';
  }
  function display() {
    let items = [];
    const {group, groups} = context;
    const header = `
      <div class="lyrics-studio-head">
        <div>
          ${group ? `<p class="lyrics-studio-label">${markupText(group.name)}</p>` : ''}
          <h2 id="lyricsStudioTitle">${group ? 'Lyrics Studio' : 'Write Lyrics'}</h2>
        </div>
        <button class="close-btn" type="button" data-lyrics="close" aria-label="Close ${group ? 'Lyrics Studio' : 'Write Lyrics'}">×</button>
      </div>`;
    if (!store) {
      dialog.innerHTML = header + '<p class="lyrics-studio-note">Drafts can’t be saved in this browser right now.</p>';
      return;
    }
    if (group) {
      try { items = store.list(group.id); } catch {
        saveError = 'Draft storage is unavailable.';
      }
    }
    const activeKey = current ? draftKey(current) : '';
    const hasSelected = items.some(row => draftKey(row) === activeKey);
    dialog.innerHTML = header + `
      ${creating ? '' : `<div class="lyrics-studio-pick">
        ${items.length ? `<label class="field"><span>Open draft</span>
          <select data-lyrics-pick><option value=""${hasSelected ? '' : ' selected'}>Choose a draft…</option>
          ${items.map(row => {
            const key = draftKey(row);
            return `<option value="${markupText(key)}"${activeKey === key ? ' selected' : ''}>${markupText(withTitle(row.title))}</option>`;
          }).join('')}</select></label>` : '<p class="lyrics-studio-empty">No songs in progress.</p>'}
        <button class="btn primary sm" type="button" data-lyrics="new">+ New song</button>
      </div>`}
      ${creating ? `<form class="lyrics-studio-create">
        ${group ? '' : `<label class="field"><span>Music group</span>
          <select name="groupId" required><option value="">Choose a group…</option>
          ${groups.map(option => `<option value="${markupText(option.id)}">${markupText(option.name)}</option>`).join('')}
          </select></label>`}
        <label class="field"><span>New song title</span><input type="text" name="title" maxlength="180" placeholder="Working title" required></label>
        <button class="btn primary sm" type="submit">Create draft</button>
        <button class="btn ghost sm" type="button" data-lyrics="cancel-new">Cancel</button>
      </form>` : editorMarkup()}
      <p class="lyrics-writing-status${saveError ? ' is-error' : ''}" role="status">${markupText(saveError || (current && !creating ? 'Saved' : ''))}</p>`;
    const textarea = dialog.querySelector('[data-draft-field="lyrics"]');
    if (textarea) {
      textarea.value = current.lyrics;
      fillPromptIdeas();
    }
  }
  function resetEditor() {
    current = null;
    pending = false;
    creating = false;
    saveError = '';
  }

  function persistCurrent() {
    if (!current || !store) return false;
    try {
      current = store.save(current);
      pending = false;
      saveError = '';
      notice('Saved');
      return true;
    } catch (error) {
      saveError = error.name === 'DraftConflict'
        ? 'A newer draft exists in another tab. Copy these unsaved changes before closing.'
        : 'Couldn’t save to this device. Copy these unsaved changes before closing.';
      pending = true;
      notice(saveError, true);
      return false;
    }
  }

  function mayLeave() {
    if (!pending) return true;
    return persistCurrent() || window.confirm('The last edits could not be saved. Leave this draft anyway?');
  }

  function leave() {
    if (mayLeave()) dialog.close();
  }

  function mount() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'lyrics-studio';
    dialog.id = 'lyricsStudio';
    dialog.setAttribute('aria-labelledby','lyricsStudioTitle');
    document.body.append(dialog);

    dialog.addEventListener('cancel', event => { event.preventDefault(); leave(); });
    dialog.addEventListener('close', () => {
      dialog.innerHTML = '';
      resetEditor();
      if (initialFocus?.isConnected) initialFocus.focus({preventScroll:true});
      else document.querySelector('[data-music="lyrics-workspace"]')?.focus({preventScroll:true});
    });

    dialog.addEventListener('change', event => {
      if (!event.target.matches('[data-lyrics-pick]')) return;
      const selection = event.target.value;
      if (!mayLeave()) {
        event.target.value = current ? draftKey(current) : '';
        return;
      }
      resetEditor();
      if (selection) {
        try {
          const candidate = store.list(context.group.id).find(row => draftKey(row) === selection);
          current = candidate ? store.load(candidate) : null;
        } catch {
          saveError = 'This draft couldn’t be opened. Your existing writing was not changed.';
        }
      }
      display();
      dialog.querySelector('[data-lyrics-pick]')?.focus({preventScroll:true});
    });

    dialog.addEventListener('input', event => {
      const kind = event.target.dataset.draftField;
      if (!current) return;
      if (event.target.matches('[data-idea-field]')) {
        const index = Number(event.target.dataset.ideaField);
        if (!Number.isInteger(index) || index < 0 || index >= current.promptIdeas.length) return;
        const promptIdeas = [...current.promptIdeas];
        promptIdeas[index] = event.target.value;
        current = {...current, promptIdeas};
      } else if (['lyrics','title'].includes(kind)) {
        current = {...current, [kind]:event.target.value};
      } else return;
      pending = true;
      persistCurrent();
    });

    dialog.addEventListener('submit', event => {
      if (!event.target.matches('.lyrics-studio-create')) return;
      event.preventDefault();
      const title = titleText(event.target.elements.title.value);
      if (!title) { notice('Add a working song title to start.', true); return; }
      const group = context.group || context.groups.find(item => item.id === event.target.elements.groupId?.value);
      if (!group) { notice('Choose a music group.', true); return; }
      try {
        current = store.save({groupId:group.id, source:'original', id:String(uid()), title, lyrics:'', revision:0});
        context.group = group;
        pending = false;
        creating = false;
        saveError = '';
        display();
        dialog.querySelector('[data-draft-field="lyrics"]')?.focus({preventScroll:true});
      } catch {
        notice('Couldn’t create a draft on this device.', true);
      }
    });

    dialog.addEventListener('click', async event => {
      const button = event.target.closest('[data-lyrics]');
      if (!button) return;
      const action = button.dataset.lyrics;
      if (action === 'close') { leave(); return; }
      if (action === 'add-idea') {
        if (!current || current.promptIdeas.length >= MAX_PROMPT_IDEAS) return;
        current = {...current, promptIdeas:[...current.promptIdeas, '']};
        pending = true;
        persistCurrent();
        refreshPromptIdeas(current.promptIdeas.length - 1);
        return;
      }
      if (action === 'remove-idea') {
        const index = Number(button.dataset.ideaIndex);
        if (!current || !Number.isInteger(index) || index < 0 || index >= current.promptIdeas.length) return;
        if (current.promptIdeas[index].trim() && !window.confirm('Remove this prompt idea?')) return;
        current = {...current, promptIdeas:current.promptIdeas.filter((_, i) => i !== index)};
        pending = true;
        persistCurrent();
        refreshPromptIdeas(Math.min(index, current.promptIdeas.length - 1));
        return;
      }
      if (action === 'copy' || action === 'copy-idea') {
        const isIdea = action === 'copy-idea';
        const field = dialog.querySelector(isIdea
          ? `[data-idea-field="${Number(button.dataset.ideaIndex)}"]`
          : '[data-draft-field="lyrics"]');
        if (!field?.value.trim()) { if (!pending) notice(isIdea ? 'Write a prompt idea first.' : 'Write a lyric first.'); return; }
        try {
          await navigator.clipboard.writeText(field.value);
          if (field.isConnected) notice(pending ? 'Copied. Your latest edits are not saved.' : isIdea ? 'Prompt idea copied' : 'Lyrics copied');
        } catch {
          if (!field.isConnected) return;
          field.focus();
          field.select();
          if (!pending) notice(`${isIdea ? 'Prompt idea' : 'Lyrics'} selected. Use your device’s copy command.`);
        }
        return;
      }
      if (action === 'delete') {
        if (!current || !window.confirm('Delete this draft?')) return;
        try {
          if (!store.remove(current)) { notice('The draft changed in another tab. Reopen to see the latest version.', true); return; }
          resetEditor();
          display();
          dialog.querySelector('[data-lyrics-pick], [data-lyrics="new"]')?.focus({preventScroll:true});
        } catch {
          notice('This draft couldn’t be deleted.', true);
        }
        return;
      }
      if (action === 'new' && mayLeave()) {
        creating = true;
        display();
        dialog.querySelector('.lyrics-studio-create input')?.focus({preventScroll:true});
      } else if (action === 'cancel-new') {
        if (!context.group) { leave(); return; }
        creating = false;
        display();
        dialog.querySelector('[data-lyrics="new"]')?.focus({preventScroll:true});
      }
    });
  }

  function open({group = null, groups = [], trigger}) {
    if (!group && !groups.length) return;
    mount();
    if (dialog.open) return;
    context = {group, groups};
    initialFocus = trigger;
    resetEditor();
    creating = !group;
    try {
      // Probe read access without writing a placeholder or touching the music library.
      const storage = window.localStorage;
      void storage.length;
      store = createDraftStore(storage);
    } catch { store = null; }
    display();
    dialog.showModal();
    (dialog.querySelector('select[name="groupId"], [data-lyrics-pick], [data-lyrics="new"]') ||
      dialog.querySelector('[data-lyrics="close"]'))?.focus({preventScroll:true});
  }
  return {open};
}
