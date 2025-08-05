// ==UserScript==
// @name         YouTube Auto Expand Comments and Replies ✅
// @name:en     YouTube Auto Expand Comments and Replies ✅
// @name:ja     YouTube コメントと返信を自動展開 ✅
// @name:zh-CN   自动展开 YouTube 评论与回复 ✅
// @name:zh-TW   自動展開 YouTube 評論與回覆 ✅
// @name:ko     YouTube 댓글 및 답글 자동 확장 ✅
// @name:fr     Déploiement automatique des commentaires YouTube ✅
// @name:es     Expansión automática de comentarios de YouTube ✅
// @name:de     YouTube-Kommentare automatisch erweitern ✅
// @name:pt-BR   Expandir automaticamente os comentários do YouTube ✅
// @name:ru     Авторазворачивание комментариев на YouTube ✅
// @description 安定動作でYouTubeのコメントと返信、「他の返信を表示」も自動展開！現行UIに完全対応。
// @description:en Reliably auto-expands YouTube comments, replies, and "Show more replies". Fully updated for current UI.
// @description:ja 安定動作でYouTubeのコメントと返信、「他の返信を表示」も自動展開！現行UIに完全対応。
// @description:zh-CN 稳定展开YouTube评论和回复，包括“显示更多回复”。兼容新界面。
// @description:zh-TW 穩定展開YouTube評論和回覆，包括「顯示更多回覆」。支援最新介面。
// @description:ko YouTube의 댓글과 답글을 안정적으로 자동 확장. 최신 UI에 대응.
// @description:fr Déploiement automatique des commentaires et réponses YouTube. Compatible avec la nouvelle interface.
// @description:es Expande automáticamente los comentarios y respuestas en YouTube. Totalmente actualizado para la nueva interfaz.
// @description:de Erweiterung von YouTube-Kommentaren und Antworten – automatisch und zuverlässig. Für aktuelle Oberfläche optimiert.
// @description:pt-BR Expande automaticamente comentários e respostas no YouTube. Compatível com a nova UI.
// @description:ru Автоматически разворачивает комментарии и ответы на YouTube. Полностью адаптирован к новому интерфейсу.
// @version       5.7.1
// @namespace    https://github.com/koyasi777/youtube-auto-comment-expander
// @author       koyasi777
// @match        *://www.youtube.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=youtube.com
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @run-at       document-end
// @license      MIT
// @homepageURL  https://github.com/koyasi777/youtube-auto-comment-expander
// @supportURL   https://github.com/koyasi777/youtube-auto-comment-expander/issues
// ==/UserScript==

(function() {
    'use strict';

    // Utility for waiting for an element to appear
    const waitForElement = (selector, callback, timeout = 15000) => {
        const obs = new MutationObserver((mutations, observer) => {
            const element = document.querySelector(selector);
            if (element) {
                observer.disconnect();
                callback(element);
            }
        });
        obs.observe(document.body, { childList: true, subtree: true });

        // Add a timeout to prevent infinite observation
        setTimeout(() => obs.disconnect(), timeout);
    };

    // Consolidated ConfigManager
    class ConfigManager {
        constructor() {
            this.defaults = {
                scriptEnabled: true,
                debugMode: false,
                initialDelay: 2500,
                clickInterval: 130,
                expandComments: true,
                expandReplies: true,
                expandNestedReplies: true,
                expandLongComments: true,
            };
        }

        get = (key) => GM_getValue(key, this.defaults[key]);
        set = (key, value) => GM_setValue(key, value);
        reset = () => {
            for (const key in this.defaults) this.set(key, this.defaults[key]);
        };

        registerMenu() {
            GM_registerMenuCommand('⚙️ Settings', () => this.showSettingsPrompt());
            GM_registerMenuCommand('🗑️ Reset Settings', () => {
                if (confirm('Are you sure you want to reset all settings?')) {
                    this.reset();
                    alert('Settings have been reset. Please reload the page to apply them.');
                }
            });
        }

        showSettingsPrompt() {
            const settingsToUpdate = {};
            for (const key in this.defaults) {
                const currentValue = this.get(key);
                const type = typeof this.defaults[key];
                let input = prompt(`${key} (${type}) [Default: ${this.defaults[key]}]\nCurrent value: ${currentValue}`, currentValue);
                if (input === null) return;

                if (type === 'boolean') {
                    settingsToUpdate[key] = input.toLowerCase() === 'true';
                } else if (type === 'number') {
                    settingsToUpdate[key] = parseInt(input, 10) || this.defaults[key];
                } else {
                    settingsToUpdate[key] = input;
                }
            }
            for (const key in settingsToUpdate) this.set(key, settingsToUpdate[key]);
            alert('Settings updated. Please reload the page to apply them.');
        }
    }

    // Main logic for expanding comments/replies
    class YouTubeCommentExpander {
        constructor(config) {
            this.config = config;
            this.observers = [];
            this.rules = [
                { name: 'ExpandComments', selector: 'ytd-comments > #sections > #contents > ytd-continuation-item-renderer, ytd-engagement-panel-section-list-renderer > #contents > ytd-continuation-item-renderer', condition: () => this.config.get('expandComments') },
                { name: 'ExpandReplies', selector: '#more-replies', condition: () => this.config.get('expandReplies') },
                { name: 'ExpandNestedReplies', selector: 'ytd-comment-replies-renderer ytd-continuation-item-renderer button', condition: () => this.config.get('expandNestedReplies') },
                { name: 'ExpandLongComments', selector: '#content-text[collapsed], .more-button.ytd-comment-view-model, tp-yt-paper-button#more:not([aria-expanded="true"])', condition: () => this.config.get('expandLongComments') },
            ];
        }

        log = (level, ...args) => {
            if (this.config.get('debugMode')) {
                console.log(`[YTCE:${level.toUpperCase()}]`, ...args);
            }
        };

        createIntersectionObserver = (callback) => {
            const observer = new IntersectionObserver(async (entries, obs) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        obs.unobserve(entry.target);
                        await new Promise(resolve => setTimeout(resolve, this.config.get('clickInterval')));
                        callback(entry.target);
                    }
                }
            }, { rootMargin: '0px 0px 500px 0px' });
            return observer;
        };

        setupObservers() {
            this.stop(); // Stop any existing observers

            // Observer for expanding comments, replies, nested replies
            const actionObserver = this.createIntersectionObserver(target => {
                const clickable = target.querySelector('button, yt-button-shape') || target;
                this.log('debug', 'Action target in view, clicking.', clickable);
                clickable.click();
            });
            this.observers.push(actionObserver);

            // Observer for expanding long comments
            if (this.config.get('expandLongComments')) {
                const readMoreObserver = this.createIntersectionObserver(async button => {
                    this.log('debug', 'ReadMore button in view, clicking.', button);
                    button.click();
                    await new Promise(resolve => setTimeout(resolve, 200));
                    const commentViewModel = button.closest('ytd-comment-view-model, ytd-comment-renderer');
                    const lessButton = commentViewModel?.querySelector('.less-button, tp-yt-paper-button#less');
                    if (lessButton) lessButton.style.display = 'none';
                });
                this.observers.push(readMoreObserver);
            }
        }

        observeNewNodes(node) {
            if (!(node instanceof Element)) return;

            this.rules.forEach(rule => {
                if (rule.condition()) {
                    const observer = rule.name === 'ExpandLongComments' ? this.observers[1] : this.observers[0];
                    if (node.matches(rule.selector)) observer.observe(node);
                    node.querySelectorAll(rule.selector).forEach(el => observer.observe(el));
                }
            });
        }

        start(commentsContainer) {
            if (!this.config.get('scriptEnabled')) {
                this.log('info', 'Script is disabled by toggle, not starting.');
                return;
            }
            if (!commentsContainer) {
                this.log('error', 'start() called without a valid container.');
                return;
            }

            this.setupObservers();
            this.observeNewNodes(commentsContainer);

            // Main MutationObserver to watch for new nodes being added
            const mainObserver = new MutationObserver(mutations => {
                for (const mutation of mutations) {
                    for (const node of mutation.addedNodes) {
                        this.observeNewNodes(node);
                    }
                }
            });
            mainObserver.observe(commentsContainer, { childList: true, subtree: true });
            this.observers.push(mainObserver);
            this.log('info', 'All observers started.');
        }

        stop() {
            this.observers.forEach(obs => obs.disconnect());
            this.observers = [];
            this.log('info', 'All observers stopped and state reset.');
        }
    }

    // UI management
    class UIManager {
        constructor(configManager, expander) {
            this.configManager = configManager;
            this.expander = expander;
            this.toggleId = 'ytce-toggle-container';
            this.uiObserver = null;
            this.icons = {
                on: `<svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 0 24 24" width="24" focusable="false"><path d="M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z"></path></svg>`,
                off: `<svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 0 24 24" width="24" focusable="false"><path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"></path></svg>`,
            };
            this.tooltips = {
                on: { ja: 'コメント自動展開: ON', en: 'Auto-expand comments: ON' },
                off: { ja: 'コメント自動展開: OFF', en: 'Auto-expand comments: OFF' },
            };
            this.injectStyles();
        }

        injectStyles() {
            GM_addStyle(`
                #${this.toggleId} {
                    position: relative; display: flex; align-items: center; margin-left: 16px;
                    border: 1px solid var(--yt-spec-mono-10, #ccc); border-radius: 16px;
                    padding: 2px 8px; height: 30px; cursor: pointer;
                    background-color: var(--yt-spec-badge-chip-background, #f2f2f2);
                    box-shadow: 0 1px 2px rgba(0,0,0,0.05);
                    transition: background-color 0.2s, border-color 0.2s;
                    -webkit-tap-highlight-color: transparent;
                }
                #${this.toggleId}:hover { background-color: var(--yt-spec-mono-15, #e0e0e0); }
                #${this.toggleId}.ytce-active {
                    background-color: var(--yt-spec-brand-button-background, #1c62b9);
                    border-color: var(--yt-spec-brand-button-background, #1c62b9);
                }
                .ytce-toggle-icon { width: 15px; height: 15px; margin-right: 6px; display: flex; align-items: center; pointer-events: none; }
                .ytce-toggle-icon svg { width: 15px; height: 15px; fill: var(--yt-spec-icon-inactive, #606060); transition: fill 0.2s; }
                #${this.toggleId}.ytce-active .ytce-toggle-icon svg { fill: #fff; }
                .ytce-toggle-switch { position: relative; display: inline-block; width: 28px; height: 14px; pointer-events: none; }
                .ytce-toggle-slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: #aaa; transition: .3s; border-radius: 14px; }
                .ytce-toggle-slider:before { position: absolute; content: ""; height: 10px; width: 10px; left: 2px; bottom: 2px; background-color: white; transition: .3s; border-radius: 50%; }
                input:checked + .ytce-toggle-slider { background-color: var(--yt-spec-call-to-action, #065fd4); }
                #${this.toggleId}.ytce-active input:checked + .ytce-toggle-slider { background-color: rgba(255,255,255,0.4); }
                input:checked + .ytce-toggle-slider:before { transform: translateX(14px); }
                #${this.toggleId} .ytce-toggle-switch input { opacity: 0; width: 0; height: 0; position: absolute; z-index: -1; pointer-events: none; }
            `);
        }

        createToggleElement() {
            if (document.getElementById(this.toggleId)) return null;
            const container = document.createElement('div');
            container.id = this.toggleId;

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';

            const iconDiv = document.createElement('div');
            iconDiv.className = 'ytce-toggle-icon';

            const switchLabel = document.createElement('label');
            switchLabel.className = 'ytce-toggle-switch';
            switchLabel.append(checkbox, Object.assign(document.createElement('span'), { className: 'ytce-toggle-slider' }));

            const tooltip = Object.assign(document.createElement('tp-yt-paper-tooltip'), { role: 'tooltip' });
            const tooltipText = Object.assign(document.createElement('div'), { id: 'tooltip', className: 'style-scope tp-yt-paper-tooltip' });
            tooltip.append(tooltipText);

            container.append(iconDiv, switchLabel, tooltip);

            const updateVisuals = (isEnabled) => {
                iconDiv.innerHTML = this.icons[isEnabled ? 'on' : 'off'];
                container.classList.toggle('ytce-active', isEnabled);
                const lang = document.documentElement.lang.startsWith('ja') ? 'ja' : 'en';
                tooltipText.textContent = this.tooltips[isEnabled ? 'on' : 'off'][lang];
            };

            const onToggleChange = () => {
                const isEnabled = checkbox.checked;
                this.configManager.set('scriptEnabled', isEnabled);
                updateVisuals(isEnabled);
                if (isEnabled) {
                    this.expander.start(getCurrentCommentsContainer());
                } else {
                    this.expander.stop();
                }
            };

            container.addEventListener('click', (e) => {
                e.stopPropagation();
                checkbox.checked = !checkbox.checked;
                onToggleChange();
            });

            checkbox.checked = this.configManager.get('scriptEnabled');
            updateVisuals(checkbox.checked);
            return container;
        }

        observeCommentsHeader(containerSelector, sortMenuSelector, insertMode) {
            waitForElement(containerSelector, (container) => {
                this.expander.stop(); // Stop previous expander instance
                const updateUI = () => this.updateCommentsHeaderUI(sortMenuSelector, insertMode);
                this.uiObserver = new MutationObserver(updateUI);
                this.uiObserver.observe(container, { childList: true, subtree: true });
                updateUI();
            });
        }

        updateCommentsHeaderUI(sortMenuSelector, insertMode) {
            const sortMenu = document.querySelector(sortMenuSelector);
            if (!sortMenu || document.getElementById(this.toggleId)) return;

            const toggleElement = this.createToggleElement();
            if (toggleElement) {
                if (insertMode === 'append') {
                    sortMenu.parentElement.appendChild(toggleElement);
                } else if (insertMode === 'after') {
                    sortMenu.insertAdjacentElement('afterend', toggleElement);
                }
                this.expander.log('debug', 'Toggle UI injected.');
            }
        }

        stop() {
            this.uiObserver?.disconnect();
            this.uiObserver = null;
        }
    }

    // Main script initialization
    const configManager = new ConfigManager();
    const expander = new YouTubeCommentExpander(configManager);
    const uiManager = new UIManager(configManager, expander);
    let currentPath = '';

    const getCurrentCommentsContainer = () => {
        if (location.pathname.startsWith('/watch')) return document.querySelector('ytd-comments#comments');
        if (location.pathname.startsWith('/shorts/')) return document.querySelector('ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]');
        return null;
    };

    const initializeScript = () => {
        const path = location.pathname + location.search;
        if (currentPath === path) return;
        currentPath = path;

        expander.stop();
        uiManager.stop();

        setTimeout(() => {
            if (location.pathname.startsWith('/shorts/')) {
                expander.log('info', 'Shorts page detected. Initializing...');
                waitForElement('#comments-button button, #comments-button a', (button) => {
                    button.click();
                    waitForElement('ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]', (container) => {
                        uiManager.observeCommentsHeader('ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]', 'ytd-engagement-panel-title-header-renderer #menu', 'after');
                        expander.start(container);
                    });
                });
            } else if (location.pathname.startsWith('/watch')) {
                expander.log('info', 'Watch page detected. Initializing...');
                uiManager.observeCommentsHeader('ytd-comments#comments', '#comments #sort-menu', 'append');
                waitForElement('ytd-comments#comments', (container) => {
                    expander.start(container);
                });
            } else {
                expander.log('info', 'Not a video page. Script is idle.');
            }
        }, configManager.get('initialDelay'));
    };

    configManager.registerMenu();
    window.addEventListener('yt-navigate-finish', initializeScript, true);
    initializeScript();
})();
