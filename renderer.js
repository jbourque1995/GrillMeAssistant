const FINAL_MESSAGE = 'Here are the answers to your questions. Please ask any more questions you have regarding the overarching idea, or followup questions you have to my answers provided. If you have no further questions, proceed with coding.';
const UNDECIDED_TEXT = 'Undecided, you can pick what you think is best in terms of user experience.';

const FORMAT_PROMPT = `Before coding, grill me on the design choices and assumptions you need from me.

Format your questions for a simple local parser. Follow these rules exactly:

1. Put each question on its own line. Numbering is optional.
2. Do not label question types. Do not write [YES/NO], [MULTIPLE CHOICE], or [FILL IN].
3. For yes/no questions, ask them as obvious yes/no or true/false questions.
4. For either/or questions, put exactly two clear options joined by the word "or" on the question line. If "or" is part of an open-ended/fill-in question, that is okay; the app can switch detected either/or questions back to fill-in.
5. For multiple-choice questions, put the choices directly below the question using a), b), c), etc.
6. For fill-in/open-ended questions, just ask the question normally.
7. Do not include answers, scoring, explanations, headings, markdown tables, or commentary.
8. Ask one clean question at a time. Keep each question concise.
9. If you omit numbering, every new non-empty question line will be treated as the next question number.

Example format:
Should the app be keyboard-first?
What should the app title be?
Should the app feel minimal or game-like?
Which output format should the final answer sheet use?
a) Numbered answers only
b) Questions and answers
c) JSON
Should fill-in responses allow multiple lines?`;

const state = {
  questions: [],
  currentIndex: 0,
  answers: {},
  editing: new Set(),
  selectedChoiceIndex: 0,
  activeTab: 'setup',
  swipeLocked: false
};

const $ = (id) => document.getElementById(id);

const els = {
  tabs: Array.from(document.querySelectorAll('.tab')),
  tabPanels: Array.from(document.querySelectorAll('.tab-panel')),
  setupButtons: Array.from(document.querySelectorAll('[data-switch-tab]')),
  formatPrompt: $('formatPrompt'),
  formatPromptMirror: $('formatPromptMirror'),
  copyPromptBtn: $('copyPromptBtn'),
  copyPromptBtn2: $('copyPromptBtn2'),
  questionInput: $('questionInput'),
  parseBtn: $('parseBtn'),
  parseSummary: $('parseSummary'),
  emptyQuiz: $('emptyQuiz'),
  quizLayout: $('quizLayout'),
  prevBtn: $('prevBtn'),
  skipBtn: $('skipBtn'),
  questionCounter: $('questionCounter'),
  questionTypeBadge: $('questionTypeBadge'),
  progressBar: $('progressBar'),
  questionCard: $('questionCard'),
  questionText: $('questionText'),
  answerArea: $('answerArea'),
  liveOutput: $('liveOutput'),
  copyLiveBtn: $('copyLiveBtn'),
  finalPanel: $('finalPanel'),
  finalOutput: $('finalOutput'),
  copyFinalBtn: $('copyFinalBtn'),
  undecidedBtn: $('undecidedBtn'),
  editQuestionBtn: $('editQuestionBtn'),
  editPanel: $('editPanel'),
  closeEditBtn: $('closeEditBtn'),
  overrideAnswerText: $('overrideAnswerText'),
  submitOverrideBtn: $('submitOverrideBtn'),
  toast: $('toast')
};

function init() {
  els.formatPrompt.value = FORMAT_PROMPT;
  els.formatPromptMirror.value = FORMAT_PROMPT;
  bindEvents();
  updateQuizVisibility();
}

function bindEvents() {
  els.tabs.forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  els.setupButtons.forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.switchTab));
  });

  els.copyPromptBtn.addEventListener('click', () => copyText(FORMAT_PROMPT, 'Prompt copied'));
  els.copyPromptBtn2.addEventListener('click', () => copyText(FORMAT_PROMPT, 'Prompt copied'));
  els.parseBtn.addEventListener('click', parseAndStart);
  els.prevBtn.addEventListener('click', previousQuestion);
  els.skipBtn.addEventListener('click', skipQuestion);
  els.copyLiveBtn.addEventListener('click', () => copyText(els.liveOutput.value, 'Answer sheet copied'));
  els.copyFinalBtn.addEventListener('click', () => copyText(els.finalOutput.value, 'Final response copied'));
  els.undecidedBtn.addEventListener('click', submitUndecidedAnswer);
  els.editQuestionBtn.addEventListener('click', openEditor);
  els.closeEditBtn.addEventListener('click', closeEditor);
  els.submitOverrideBtn.addEventListener('click', submitOverrideAnswer);
  els.overrideAnswerText.addEventListener('keydown', handleOverrideKeydown);

  document.addEventListener('keydown', handleGlobalKeydown);
}

function switchTab(tabName) {
  state.activeTab = tabName;
  els.tabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === tabName));
  els.tabPanels.forEach((panel) => panel.classList.toggle('active', panel.id === tabName));
}

function parseAndStart() {
  const raw = els.questionInput.value.trim();
  const parsed = parseQuestions(raw);

  state.questions = parsed;
  state.currentIndex = 0;
  state.answers = {};
  state.editing = new Set();
  state.selectedChoiceIndex = 0;
  state.swipeLocked = false;
  closeEditor();

  if (!parsed.length) {
    els.parseSummary.textContent = 'No questions were detected. Nothing changed.';
    updateQuizVisibility();
    return;
  }

  els.parseSummary.textContent = `Parsed ${parsed.length} question${parsed.length === 1 ? '' : 's'}. Existing answers were cleared.`;
  updateQuizVisibility();
  renderCurrentQuestion(true);
  updateOutputs();
  switchTab('quiz');
}

function parseQuestions(raw) {
  if (!raw) return [];

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const questions = [];
  let current = null;
  let nextAutoNumber = 1;

  const pushCurrent = () => {
    if (!current) return;
    questions.push(finalizeQuestion(current));
    current = null;
  };

  const startQuestion = (number, text) => {
    pushCurrent();
    current = {
      number,
      text: cleanQuestionText(text),
      options: []
    };
    nextAutoNumber = Math.max(nextAutoNumber, number + 1);
  };

  for (const originalLine of lines) {
    const line = originalLine.trim();
    if (!line) continue;

    const numberedQuestionMatch = line.match(/^(\d{1,3})[.)]\s+(.+)$/);
    if (numberedQuestionMatch) {
      startQuestion(Number(numberedQuestionMatch[1]), numberedQuestionMatch[2]);
      continue;
    }

    const optionMatch = line.match(/^([a-zA-Z]|\d{1,2})[.)]\s+(.+)$/);
    if (optionMatch && current) {
      current.options.push(cleanOptionText(optionMatch[2]));
      continue;
    }

    if (shouldIgnoreLine(line)) continue;

    // If ChatGPT omits numbering, every non-empty non-option line becomes
    // the next question in order: first line = 1, second line = 2, etc.
    startQuestion(nextAutoNumber, line);
  }

  pushCurrent();
  return questions.filter((question) => question.text || question.options.length);
}

function shouldIgnoreLine(line) {
  const lower = line.toLowerCase();
  if (lower.startsWith('answer:') || lower.startsWith('explanation:') || lower.startsWith('because ')) return true;
  if (lower.startsWith('- ') || lower.startsWith('* ')) return true;
  if (/^#{1,6}\s+/.test(line)) return true;
  if (/^```/.test(line)) return true;
  return false;
}

function finalizeQuestion(rawQuestion) {
  const orOptions = extractOrOptions(rawQuestion.text);
  const type = inferType(rawQuestion.text, rawQuestion.options, orOptions);
  return {
    number: rawQuestion.number,
    text: rawQuestion.text,
    type,
    detectedType: type,
    orOptions: orOptions || null,
    options: type === 'or' ? orOptions : rawQuestion.options
  };
}

function inferType(text, options, orOptions = null) {
  if (options.length) return 'multiple';

  const normalized = text.toLowerCase().trim();
  if (/\btrue\s*\/\s*false\b|\btrue or false\b/.test(normalized)) return 'truefalse';
  if (/\byes\s*\/\s*no\b|\byes or no\b/.test(normalized)) return 'yesno';

  if (orOptions) return 'or';

  const firstWord = normalized.split(/\s+/)[0]?.replace(/[^a-z]/g, '');
  const yesNoStarters = new Set([
    'am', 'are', 'can', 'could', 'did', 'do', 'does', 'has', 'have', 'is', 'may', 'might',
    'must', 'shall', 'should', 'was', 'were', 'will', 'would'
  ]);

  if (yesNoStarters.has(firstWord)) return 'yesno';

  return 'fill';
}

function extractOrOptions(text) {
  const lower = text.toLowerCase();
  if (/\byes\s*\/\s*no\b|\byes or no\b|\btrue\s*\/\s*false\b|\btrue or false\b|\bwhether or not\b/.test(lower)) {
    return null;
  }

  let clause = text
    .replace(/^[-*]\s*/, '')
    .replace(/[?!.]+$/g, '')
    .trim();

  if (!/\sor\s/i.test(clause)) return null;

  // For prompts like "Choose a format: simple or detailed", only parse the choice clause.
  if (clause.includes(':')) {
    clause = clause.slice(clause.lastIndexOf(':') + 1).trim();
  }

  const parts = clause.split(/\s+or\s+/i);
  if (parts.length !== 2) return null;

  let left = cleanOrOption(parts[0], true);
  let right = cleanOrOption(parts[1], false);

  if (!left || !right) return null;
  if (left.length > 120 || right.length > 120) return null;

  return [left, right];
}

function cleanOrOption(value, isLeftSide) {
  let option = String(value || '')
    .replace(/[?!.]+$/g, '')
    .replace(/^,+|,+$/g, '')
    .trim();

  if (isLeftSide) {
    const commaTail = option.split(',').pop().trim();
    if (commaTail) option = commaTail;

    const markerMatch = option.match(/(?:^|\b)(?:between|as|be|being|is|are|was|were|feel|feels|look|looks|act|acts|run|runs|work|works|use|uses|using|want|wants|prefer|choose|pick|select|support|allow|show|display|render|store|save|keep|make|create|set|called|named|labeled|formatted as)\s+(.+)$/i);
    if (markerMatch) option = markerMatch[1].trim();
  }

  option = option
    .replace(/^(?:should|would|could|can|do|does|did|is|are|was|were|will|shouldn't|wouldn't|couldn't)\s+/i, '')
    .replace(/^(?:it|this|that|the app|the ui|the output|the parser)\s+/i, '')
    .replace(/^['"]|['"]$/g, '')
    .trim();

  return option;
}

function cleanQuestionText(text) {
  return text
    .replace(/^[-*]\s*/, '')
    .replace(/\s+$/g, '')
    .trim();
}

function cleanOptionText(text) {
  return text
    .replace(/^['"]|['"]$/g, '')
    .trim();
}

function updateQuizVisibility() {
  const hasQuestions = state.questions.length > 0;
  els.emptyQuiz.classList.toggle('hidden', hasQuestions);
  els.quizLayout.classList.toggle('hidden', !hasQuestions);
}

function renderCurrentQuestion(isEntering = false) {
  if (!state.questions.length) return;

  const question = currentQuestion();
  state.selectedChoiceIndex = Math.min(state.selectedChoiceIndex, Math.max(question.options.length - 1, 0));

  els.questionCounter.textContent = `Question ${state.currentIndex + 1} / ${state.questions.length}`;
  els.questionTypeBadge.textContent = typeLabel(question.type);
  els.progressBar.style.width = `${((state.currentIndex + 1) / state.questions.length) * 100}%`;
  els.prevBtn.disabled = state.currentIndex === 0;
  els.skipBtn.textContent = state.currentIndex === state.questions.length - 1 ? 'Finish →' : 'Skip →';
  els.questionText.textContent = question.text || '(No question text)';

  els.questionCard.classList.remove('swipe-left', 'swipe-right', 'swipe-up', 'entering');
  if (isEntering) {
    void els.questionCard.offsetWidth;
    els.questionCard.classList.add('entering');
  }

  if (question.type === 'yesno' || question.type === 'truefalse') renderBoolean(question);
  else if (question.type === 'or') renderOrChoice(question);
  else if (question.type === 'multiple') renderMultiple(question);
  else renderFill(question);

  syncEditorIfOpen();
  updateOutputs();
}

function currentQuestion() {
  return state.questions[state.currentIndex];
}

function typeLabel(type) {
  if (type === 'yesno') return 'yes/no';
  if (type === 'truefalse') return 'true/false';
  if (type === 'multiple') return 'multiple choice';
  if (type === 'or') return 'either/or';
  return 'fill in';
}

function renderBoolean(question) {
  const isTrueFalse = question.type === 'truefalse';
  const leftValue = isTrueFalse ? 'false' : 'no';
  const rightValue = isTrueFalse ? 'true' : 'yes';

  els.answerArea.innerHTML = `
    <div class="boolean-grid">
      <button class="boolean-btn no" data-answer="${leftValue}">${capitalize(leftValue)}<small>← Left arrow</small></button>
      <button class="boolean-btn yes" data-answer="${rightValue}">${capitalize(rightValue)}<small>Right arrow →</small></button>
    </div>
  `;

  els.answerArea.querySelectorAll('[data-answer]').forEach((button) => {
    button.addEventListener('click', () => submitAnswer({ kind: question.type, value: button.dataset.answer }, button.dataset.answer === rightValue ? 'right' : 'left'));
  });
}

function renderOrChoice(question) {
  const leftValue = question.options?.[0] || 'Option 1';
  const rightValue = question.options?.[1] || 'Option 2';

  els.answerArea.innerHTML = `
    <div class="boolean-grid">
      <button class="boolean-btn either-left" data-index="0">${escapeHTML(leftValue)}<small>← Left arrow</small></button>
      <button class="boolean-btn either-right" data-index="1">${escapeHTML(rightValue)}<small>Right arrow →</small></button>
    </div>
    <div class="or-mode-row">
      <button id="orToFillBtn" class="ghost-btn or-mode-btn">Answer as fill-in instead</button>
    </div>
  `;

  els.answerArea.querySelectorAll('[data-index]').forEach((button) => {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.index);
      submitAnswer({ kind: 'or', value: question.options[index] || '' }, index === 0 ? 'left' : 'right');
    });
  });

  const orToFillBtn = $('orToFillBtn');
  if (orToFillBtn) orToFillBtn.addEventListener('click', () => setCurrentQuestionMode('fill'));
}

function renderMultiple(question) {
  if (!question.options.length) {
    els.answerArea.innerHTML = `
      <div class="fill-wrap">
        <p class="hint">This question is marked multiple choice, but it has no options. Use Edit to add options or change the type.</p>
      </div>
    `;
    return;
  }

  const buttons = question.options.map((option, index) => {
    const letter = indexToLetter(index);
    const active = index === state.selectedChoiceIndex ? ' active' : '';
    return `<button class="choice-btn${active}" data-index="${index}"><span class="choice-letter">${letter}</span><span>${escapeHTML(option)}</span></button>`;
  }).join('');

  els.answerArea.innerHTML = `<div class="choices-list">${buttons}</div>`;

  els.answerArea.querySelectorAll('.choice-btn').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedChoiceIndex = Number(button.dataset.index);
      submitMultipleSelection();
    });
  });
}

function renderFill(question) {
  const existing = getDraftValue(question.number) || '';
  const orToggle = question.orOptions ? '<button id="fillToOrBtn" class="ghost-btn or-mode-btn">Use either/or buttons instead</button>' : '';
  els.answerArea.innerHTML = `
    <div class="fill-wrap">
      ${orToggle ? `<div class="or-mode-row fill-mode">${orToggle}</div>` : ''}
      <textarea id="fillInput" class="fill-input" placeholder="Type your answer. Enter submits. Shift+Enter creates a new line.">${escapeHTML(existing)}</textarea>
      <div class="fill-actions">
        <span>Enter submits · Shift+Enter adds a line</span>
        <button id="submitFillBtn" class="primary-btn">Submit answer</button>
      </div>
    </div>
  `;

  const fillInput = $('fillInput');
  const submitButton = $('submitFillBtn');
  const fillToOrBtn = $('fillToOrBtn');
  if (fillToOrBtn) fillToOrBtn.addEventListener('click', () => setCurrentQuestionMode('or'));
  fillInput.focus();
  fillInput.setSelectionRange(fillInput.value.length, fillInput.value.length);

  fillInput.addEventListener('input', () => {
    const previous = state.answers[question.number] || {};
    state.answers[question.number] = { ...previous, kind: 'fill', value: fillInput.value, draft: true };
    state.editing.add(question.number);
    updateOutputs();
  });

  fillInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitFillAnswer();
    }
  });

  submitButton.addEventListener('click', submitFillAnswer);
}

function setCurrentQuestionMode(mode) {
  const question = currentQuestion();
  if (!question || !question.orOptions) return;
  question.type = mode === 'or' ? 'or' : 'fill';
  if (question.type === 'or') question.options = question.orOptions;
  renderCurrentQuestion(true);
}

function getDraftValue(questionNumber) {
  const answer = state.answers[questionNumber];
  if (!answer) return '';
  if (answer.kind === 'fill' || answer.kind === 'override') return answer.value;
  return '';
}

function submitFillAnswer() {
  const question = currentQuestion();
  const input = $('fillInput');
  submitAnswer({ kind: 'fill', value: input ? input.value.trim() : '' }, 'up');
}

function submitMultipleSelection() {
  const question = currentQuestion();
  const index = Math.max(0, Math.min(state.selectedChoiceIndex, question.options.length - 1));
  const optionText = question.options[index] || '';
  submitAnswer({ kind: 'multiple', choiceIndex: index, value: optionText }, 'up');
}

function submitUndecidedAnswer() {
  submitAnswer({ kind: 'undecided', value: UNDECIDED_TEXT }, 'up');
}

function submitAnswer(answer, direction = 'up') {
  if (state.swipeLocked || !state.questions.length) return;

  const question = currentQuestion();
  state.answers[question.number] = { ...answer, draft: false };
  state.editing.delete(question.number);
  updateOutputs();

  animateAndAdvance(direction);
}

function animateAndAdvance(direction) {
  state.swipeLocked = true;
  const className = direction === 'left' ? 'swipe-left' : direction === 'right' ? 'swipe-right' : 'swipe-up';
  els.questionCard.classList.add(className);

  window.setTimeout(() => {
    if (state.currentIndex < state.questions.length - 1) {
      state.currentIndex += 1;
      state.selectedChoiceIndex = 0;
      state.swipeLocked = false;
      renderCurrentQuestion(true);
    } else {
      state.swipeLocked = false;
      renderCurrentQuestion(true);
      showFinished();
    }
  }, 235);
}

function showFinished() {
  updateOutputs();
  els.finalPanel.classList.remove('hidden');
  els.finalPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  toast('Round complete');
}

function previousQuestion() {
  if (!state.questions.length || state.currentIndex === 0) return;
  state.currentIndex -= 1;
  const question = currentQuestion();
  if (state.answers[question.number]) state.editing.add(question.number);
  state.selectedChoiceIndex = inferSelectedChoiceIndex(question);
  renderCurrentQuestion(true);
}

function skipQuestion() {
  if (!state.questions.length) return;
  if (state.currentIndex < state.questions.length - 1) {
    state.currentIndex += 1;
    state.selectedChoiceIndex = inferSelectedChoiceIndex(currentQuestion());
    renderCurrentQuestion(true);
  } else {
    showFinished();
  }
}

function inferSelectedChoiceIndex(question) {
  const answer = state.answers[question.number];
  if (answer?.kind === 'multiple') return answer.choiceIndex || 0;
  return 0;
}

function handleGlobalKeydown(event) {
  if (state.activeTab !== 'quiz' || !state.questions.length || state.swipeLocked) return;
  if (els.editPanel && !els.editPanel.classList.contains('hidden')) return;

  const active = document.activeElement;
  const activeIsTextarea = active && active.tagName === 'TEXTAREA';
  const question = currentQuestion();

  if (question.type === 'fill') return;

  if (question.type === 'yesno' || question.type === 'truefalse' || question.type === 'or') {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const value = question.type === 'truefalse' ? 'false' : question.type === 'or' ? question.options[0] : 'no';
      submitAnswer({ kind: question.type, value }, 'left');
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      const value = question.type === 'truefalse' ? 'true' : question.type === 'or' ? question.options[1] : 'yes';
      submitAnswer({ kind: question.type, value }, 'right');
    }
    return;
  }

  if (question.type === 'multiple') {
    if (!question.options.length) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.selectedChoiceIndex = (state.selectedChoiceIndex - 1 + question.options.length) % question.options.length;
      renderMultiple(question);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.selectedChoiceIndex = (state.selectedChoiceIndex + 1) % question.options.length;
      renderMultiple(question);
    } else if (event.key === 'Enter' && !activeIsTextarea) {
      event.preventDefault();
      submitMultipleSelection();
    } else if (/^[a-zA-Z]$/.test(event.key)) {
      const index = letterToIndex(event.key);
      if (index >= 0 && index < question.options.length) {
        event.preventDefault();
        state.selectedChoiceIndex = index;
        submitMultipleSelection();
      }
    } else if (/^[1-9]$/.test(event.key)) {
      const index = Number(event.key) - 1;
      if (index >= 0 && index < question.options.length) {
        event.preventDefault();
        state.selectedChoiceIndex = index;
        submitMultipleSelection();
      }
    }
  }
}

function openEditor() {
  if (!state.questions.length) return;
  syncEditorIfOpen(true);
  els.editPanel.classList.remove('hidden');
  els.overrideAnswerText.focus();
  els.overrideAnswerText.setSelectionRange(els.overrideAnswerText.value.length, els.overrideAnswerText.value.length);
}

function closeEditor() {
  els.editPanel.classList.add('hidden');
}

function syncEditorIfOpen(force = false) {
  if (!force && els.editPanel.classList.contains('hidden')) return;
  const question = currentQuestion();
  if (!question) return;
  els.overrideAnswerText.value = getAnswerValue(question.number);
}

function handleOverrideKeydown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submitOverrideAnswer();
  }
}

function submitOverrideAnswer() {
  const question = currentQuestion();
  if (!question) return;

  const value = els.overrideAnswerText.value.trim();
  closeEditor();
  submitAnswer({ kind: 'override', value }, 'up');
}

function getAnswerValue(questionNumber) {
  const answer = state.answers[questionNumber];
  if (!answer) return '';
  return String(answer.value ?? '');
}

function updateOutputs() {
  const answerSheet = buildAnswerSheet();
  els.liveOutput.value = answerSheet;
  els.finalOutput.value = answerSheet.trim() ? `${FINAL_MESSAGE}\n\n${answerSheet}` : FINAL_MESSAGE;

  const allQuestionsAnswered = state.questions.length > 0 && state.questions.every((question) => {
    const answer = state.answers[question.number];
    return answer && !state.editing.has(question.number) && !answer.draft;
  });

  els.finalPanel.classList.toggle('hidden', !allQuestionsAnswered);
}

function buildAnswerSheet() {
  return state.questions
    .map((question) => {
      const answer = state.answers[question.number];
      if (!answer || state.editing.has(question.number) || answer.draft) return '';
      return formatAnswerLine(question.number, answer);
    })
    .filter(Boolean)
    .join('\n');
}

function formatAnswerLine(number, answer) {
  if (answer.kind === 'multiple') {
    return `${number}. ${indexToLetter(answer.choiceIndex).toLowerCase()}) ${sanitizeOutputAnswer(answer.value)}`;
  }
  if (answer.kind === 'fill' || answer.kind === 'or' || answer.kind === 'override' || answer.kind === 'undecided') {
    return `${number}. ${sanitizeOutputAnswer(answer.value)}`;
  }
  return `${number}. ${sanitizeOutputAnswer(String(answer.value).toLowerCase())}`;
}

function sanitizeOutputAnswer(value) {
  return String(value ?? '')
    .trim()
    .replace(/[“”"]/g, '')
    .replace(/^[‘']+|[’']+$/g, '')
    .trim();
}

async function copyText(text, message) {
  const value = String(text || '');
  if (!value.trim()) {
    toast('Nothing to copy');
    return;
  }

  try {
    if (window.grillMeClipboard?.copyText) {
      await window.grillMeClipboard.copyText(value);
      toast(message);
      return;
    }

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      toast(message);
      return;
    }

    fallbackCopyText(value);
    toast(message);
  } catch (error) {
    try {
      fallbackCopyText(value);
      toast(message);
    } catch (fallbackError) {
      console.error('Copy failed:', error, fallbackError);
      toast('Copy failed — select the text and press Ctrl+C');
    }
  }
}

function fallbackCopyText(value) {
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  const copied = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!copied) {
    throw new Error('document.execCommand copy failed');
  }
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => els.toast.classList.add('hidden'), 1800);
}

function indexToLetter(index) {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const remainder = (n - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function letterToIndex(letter) {
  return letter.toUpperCase().charCodeAt(0) - 65;
}

function capitalize(value) {
  return String(value).charAt(0).toUpperCase() + String(value).slice(1);
}

function escapeHTML(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

init();
