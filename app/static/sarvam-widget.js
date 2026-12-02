(function () {
  'use strict';

  const SUPPORT_MAILTO = 'mailto:gobullinfo@gmail.com?subject=GoBull%20Support%20Request';
  const SESSION_KEY = 'gb_sarvam_widget_sid';

  function getSessionId() {
    let sid = '';
    try {
      sid = localStorage.getItem(SESSION_KEY) || '';
      if (!sid) {
        sid = 'gb-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
        localStorage.setItem(SESSION_KEY, sid);
      }
    } catch (_) {
      sid = 'gb-' + Date.now().toString(36);
    }
    return sid;
  }

  function createEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function initWidget() {
    if (document.getElementById('gb-sarvam-widget-root')) return;

    const sessionId = getSessionId();
    const history = [];
    let busy = false;

    const root = createEl('div', '');
    root.id = 'gb-sarvam-widget-root';

    const fab = createEl('button', 'gb-chat-fab');
    fab.type = 'button';
    fab.setAttribute('aria-label', 'Open SarvamGB support chat');
    const dot = createEl('span', 'gb-chat-fab-dot');
    fab.appendChild(dot);
    fab.appendChild(document.createTextNode('Ask SarvamGB'));

    const drawer = createEl('section', 'gb-chat-drawer hidden');
    drawer.setAttribute('aria-label', 'SarvamGB Support Assistant');

    // Header
    const head = createEl('div', 'gb-chat-head');
    const titleWrap = createEl('div', 'gb-chat-title');
    const avatar = createEl('div', 'gb-chat-avatar', 'GB');
    const titleText = createEl('div', '');
    titleText.appendChild(createEl('strong', '', 'SarvamGB Assistant'));
    titleText.appendChild(createEl('small', '', 'GoBull Support & Education'));
    titleWrap.appendChild(avatar);
    titleWrap.appendChild(titleText);

    const headActions = createEl('div', 'gb-chat-head-actions');
    const supportBtn = createEl('a', 'gb-chat-support-link', 'Contact support');
    supportBtn.href = SUPPORT_MAILTO;
    const closeBtn = createEl('button', 'gb-chat-close', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close chat');
    headActions.appendChild(supportBtn);
    headActions.appendChild(closeBtn);
    head.appendChild(titleWrap);
    head.appendChild(headActions);

    // Message list
    const msgList = createEl('div', 'gb-chat-messages');

    // Error banner
    const errorBox = createEl('div', 'gb-chat-error hidden');
    const errorText = createEl('span', '');
    const errorSupport = createEl('a', 'gb-chat-support-link', 'Contact support');
    errorSupport.href = SUPPORT_MAILTO;
    errorBox.appendChild(errorText);
    errorBox.appendChild(errorSupport);

    // Input form
    const form = createEl('form', 'gb-chat-form');
    const input = createEl('input', 'gb-chat-input');
    input.type = 'text';
    input.maxLength = 1000;
    input.placeholder = 'Ask about GoBull features, plans, or support...';
    input.setAttribute('aria-label', 'Message SarvamGB');
    const sendBtn = createEl('button', 'gb-chat-send', 'Send');
    sendBtn.type = 'submit';
    form.appendChild(input);
    form.appendChild(sendBtn);

    // Footer
    const footer = createEl('div', 'gb-chat-footer');
    footer.appendChild(createEl('span', '', 'Educational paper trading support'));
    const footerLink = createEl('a', '', 'gobullinfo@gmail.com');
    footerLink.href = SUPPORT_MAILTO;
    footer.appendChild(footerLink);

    drawer.appendChild(head);
    drawer.appendChild(msgList);
    drawer.appendChild(errorBox);
    drawer.appendChild(form);
    drawer.appendChild(footer);

    root.appendChild(fab);
    root.appendChild(drawer);
    document.body.appendChild(root);

    function scrollBottom() {
      msgList.scrollTop = msgList.scrollHeight;
    }

    function showError(msg) {
      errorText.textContent = msg;
      errorBox.classList.remove('hidden');
    }

    function clearError() {
      errorBox.classList.add('hidden');
      errorText.textContent = '';
    }

    function addUserBubble(text) {
      const wrap = createEl('div', 'gb-msg user');
      wrap.appendChild(createEl('div', 'gb-msg-bubble', text));
      msgList.appendChild(wrap);
      scrollBottom();
    }

    function createAssistantBubble(questionText) {
      const wrap = createEl('div', 'gb-msg assistant');
      const bubble = createEl('div', 'gb-msg-bubble', '');
      const meta = createEl('div', 'gb-msg-meta hidden');
      const fbRow = createEl('div', 'gb-feedback-row hidden');
      fbRow.appendChild(createEl('span', '', 'Was this helpful?'));

      const upBtn = createEl('button', 'gb-fb-btn', '👍 Yes');
      upBtn.type = 'button';
      const downBtn = createEl('button', 'gb-fb-btn', '👎 No');
      downBtn.type = 'button';
      const fbStatus = createEl('span', '');

      fbRow.appendChild(upBtn);
      fbRow.appendChild(downBtn);
      fbRow.appendChild(fbStatus);

      wrap.appendChild(bubble);
      wrap.appendChild(meta);
      wrap.appendChild(fbRow);
      msgList.appendChild(wrap);
      scrollBottom();

      let currentIntent = '';
      let currentAnswer = '';

      async function sendFeedback(helpful, clickedBtn) {
        upBtn.disabled = true;
        downBtn.disabled = true;
        clickedBtn.classList.add('active');
        try {
          const res = await fetch('/api/chat/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId,
              question: questionText,
              answer: currentAnswer,
              helpful,
              intent: currentIntent,
            }),
          });
          fbStatus.textContent = res.ok ? 'Thanks for your feedback!' : 'Feedback noted.';
        } catch (_) {
          fbStatus.textContent = 'Could not save feedback.';
        }
      }

      upBtn.addEventListener('click', () => sendFeedback(true, upBtn));
      downBtn.addEventListener('click', () => sendFeedback(false, downBtn));

      return {
        setText(t) {
          currentAnswer = t;
          bubble.textContent = t;
          scrollBottom();
        },
        finalize(metaInfo) {
          currentIntent = (metaInfo && metaInfo.intent) || '';
          if (metaInfo && Array.isArray(metaInfo.sources) && metaInfo.sources.length) {
            meta.textContent = 'Sources: ' + metaInfo.sources.join(', ');
            meta.classList.remove('hidden');
          }
          fbRow.classList.remove('hidden');
          scrollBottom();
        },
      };
    }

    function addWelcome() {
      const welcome = createEl('div', 'gb-msg assistant');
      welcome.appendChild(
        createEl(
          'div',
          'gb-msg-bubble',
          "Hi! I'm SarvamGB, GoBull's assistant. Ask me about GoBull's paper trading features, plans, risk limits, Market Academy, or support."
        )
      );
      msgList.appendChild(welcome);
    }

    addWelcome();

    function toggleDrawer(forceOpen) {
      const shouldOpen = forceOpen !== undefined ? forceOpen : drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden', !shouldOpen);
      if (shouldOpen) {
        input.focus();
        scrollBottom();
      }
    }

    fab.addEventListener('click', () => toggleDrawer());
    closeBtn.addEventListener('click', () => toggleDrawer(false));

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (busy) return;
      const question = input.value.trim();
      if (!question) return;

      clearError();
      input.value = '';
      busy = true;
      sendBtn.disabled = true;

      addUserBubble(question);

      const typing = createEl('div', 'gb-typing');
      typing.appendChild(createEl('span'));
      typing.appendChild(createEl('span'));
      typing.appendChild(createEl('span'));
      msgList.appendChild(typing);
      scrollBottom();

      let assistantUI = null;
      let streamedText = '';
      let finalMeta = { intent: '', sources: [], confidence: 0 };

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: question,
            sessionId,
            history: history.slice(-6),
          }),
        });

        if (!res.ok) {
          let detail = 'Unable to reach SarvamGB right now.';
          try {
            const errJson = await res.json();
            if (errJson && errJson.detail) detail = String(errJson.detail);
          } catch (_) {}
          throw new Error(detail);
        }

        typing.remove();
        assistantUI = createAssistantBubble(question);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith('data: ')) continue;
            const payload = JSON.parse(line.slice(6));
            if (payload.type === 'meta') {
              finalMeta = payload;
            } else if (payload.type === 'delta') {
              streamedText += payload.text || '';
              assistantUI.setText(streamedText);
            } else if (payload.type === 'done') {
              finalMeta = payload;
              if (payload.answer) {
                streamedText = payload.answer;
                assistantUI.setText(streamedText);
              }
            }
          }
        }

        assistantUI.finalize(finalMeta);
        history.push({ role: 'user', content: question });
        history.push({ role: 'assistant', content: streamedText });
        if (history.length > 6) history.splice(0, history.length - 6);
      } catch (err) {
        if (typing.parentNode) typing.remove();
        showError((err && err.message) || 'Something went wrong. Please try again or contact support.');
      } finally {
        busy = false;
        sendBtn.disabled = false;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWidget);
  } else {
    initWidget();
  }
})();
