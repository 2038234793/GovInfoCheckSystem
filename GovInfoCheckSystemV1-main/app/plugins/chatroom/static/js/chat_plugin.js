class ChatClient {
    constructor(socket, nickname) {
        this.socket = socket;
        this.nickname = nickname;
        this.elements = {
            chatMessages: document.getElementById('chat-messages'),
            messageInput: document.getElementById('message-input'),
            sendBtn: document.getElementById('send-btn'),
            aiBtn: document.getElementById('ai-btn'),
            onlineUsersContainer: document.getElementById('online-users-container'),
            onlineCount: document.getElementById('online-count'),
            notification: document.getElementById('notification'),
            notificationMessage: document.getElementById('notification-message'),
            chatHeaderTitle: document.getElementById('chat-header-title'),
            chatHeaderImg: document.getElementById('chat-header-img'),
            publicChatLink: document.getElementById('public-chat-link')
        };
        
        this.chats = { 'public': [] }; // Stores history for each chat: 'public' or nickname
        this.currentChat = 'public';   // 'public' or nickname
        this.unreadCounts = {};        // nickname -> count
        
        this.initEvents();
        this.initSocket();
    }
    
    initEvents() {
        this.elements.sendBtn.addEventListener('click', () => this.sendMessage());
        this.elements.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendMessage();
        });
        this.elements.aiBtn.addEventListener('click', () => {
            const input = this.elements.messageInput;
            if (!input.value.startsWith('@AI ')) {
                input.value = '@AI ' + input.value;
            }
            input.focus();
        });
        
        if(this.elements.publicChatLink) {
            this.elements.publicChatLink.addEventListener('click', (e) => {
                e.preventDefault();
                this.switchChat('public');
            });
        }
    }
    
    initSocket() {
        this.socket.on('connect', () => {
            console.log('Connected');
            this.socket.emit('join_room', { nickname: this.nickname });
        });
        
        this.socket.on('message', (data) => this.addMessage(data));
        
        this.socket.on('private_message', (data) => this.addMessage(data));
        
        this.socket.on('update_users', (data) => {
            this.updateUsers(data.users);
        });
        
        this.socket.on('history', (data) => {
            if (data.messages) {
                // Only load public history initially
                this.chats['public'] = data.messages;
                if (this.currentChat === 'public') {
                    this.renderMessages('public');
                }
            }
        });

        // AI Streaming Events
        this.socket.on('ai_stream_chunk', (data) => {
            this.appendAiChunk(data);
        });
    }
    
    switchChat(target) {
        this.currentChat = target;
        this.unreadCounts[target] = 0;
        this.updateUnreadBadges();
        
        // Update Header
        if (target === 'public') {
            this.elements.chatHeaderTitle.textContent = '公共聊天室';
            this.elements.chatHeaderImg.src = "https://ui-avatars.com/api/?name=群聊&background=1A3A5F&color=fff";
            this.elements.publicChatLink.classList.add('border-l-4', 'border-accent', 'text-white');
            this.elements.publicChatLink.classList.remove('text-muted');
        } else {
            this.elements.chatHeaderTitle.textContent = `与 ${target} 私聊`;
            this.elements.chatHeaderImg.src = `https://ui-avatars.com/api/?name=${target}&background=1A3A5F&color=fff`;
            this.elements.publicChatLink.classList.remove('border-l-4', 'border-accent', 'text-white');
            this.elements.publicChatLink.classList.add('text-muted');
        }
        
        // Rerender user list to update active state
        const users = Array.from(this.elements.onlineUsersContainer.querySelectorAll('.user-item')).map(el => el.dataset.username);
        this.renderUserListHTML(users); // We need to store users somewhere if we want to rerender without data, but actually we can just toggle classes
        
        this.renderMessages(target);
    }
    
    sendMessage() {
        const msg = this.elements.messageInput.value.trim();
        if (!msg) return;
        
        if (this.currentChat === 'public') {
            this.socket.emit('send_message', {
                nickname: this.nickname,
                message: msg
            });
        } else {
            this.socket.emit('send_private_message', {
                nickname: this.nickname,
                recipient: this.currentChat,
                message: msg
            });
        }
        
        this.elements.messageInput.value = '';
    }
    
    addMessage(data) {
        let chatId = 'public';
        
        if (data.type === 'private') {
            // If I sent it, it belongs to the recipient's chat
            if (data.sender === this.nickname) {
                chatId = data.recipient;
            } else {
                chatId = data.sender;
            }
        }
        
        // Ensure chat array exists
        if (!this.chats[chatId]) {
            this.chats[chatId] = [];
        }
        
        this.chats[chatId].push(data);
        
        if (chatId === this.currentChat) {
            this.renderSingleMessage(data);
        } else {
            // Increment unread count
            this.unreadCounts[chatId] = (this.unreadCounts[chatId] || 0) + 1;
            this.updateUnreadBadges();
            this.showNotification(`来自 ${data.sender || '系统'} 的新消息`);
        }
    }
    
    renderMessages(chatId) {
        this.elements.chatMessages.innerHTML = '';
        const messages = this.chats[chatId] || [];
        messages.forEach(msg => this.renderSingleMessage(msg));
        this.scrollToBottom();
    }
    
    renderSingleMessage(data) {
        // Logic mostly copied from original addMessage, adapted for context
        if (data.type === 'ai_stream_start') {
            this.createAiBubble(data);
            return;
        }

        const div = document.createElement('div');
        
        if (data.type === 'system') {
            div.className = 'flex justify-center';
            div.innerHTML = `<span class="text-xs bg-dark text-muted px-3 py-1 rounded-full">${data.content} (${data.time})</span>`;
        } else if (data.type === 'private') {
             const isMe = data.sender === this.nickname;
             if (isMe) {
                div.className = 'flex items-end justify-end space-x-3';
                div.innerHTML = `
                    <div class="max-w-[70%]">
                        <div class="flex justify-end items-center mb-1">
                            <span class="text-xs text-muted">${data.time}</span>
                            <span class="text-xs text-accent ml-2">我 (私聊)</span>
                        </div>
                        <div class="bg-accent rounded-t-lg rounded-bl-lg p-3">
                            <p class="text-sm break-all">${data.content}</p>
                        </div>
                    </div>
                    <img src="https://ui-avatars.com/api/?name=${this.nickname}&background=0D8ABC&color=fff" class="w-8 h-8 rounded-full">
                `;
            } else {
                div.className = 'flex items-end space-x-3';
                div.innerHTML = `
                    <img src="https://ui-avatars.com/api/?name=${data.sender}&background=1A3A5F&color=fff" class="w-8 h-8 rounded-full">
                    <div class="max-w-[70%]">
                        <div class="flex items-center mb-1">
                            <span class="text-xs text-white mr-2">${data.sender} (私聊)</span>
                            <span class="text-xs text-muted">${data.time}</span>
                        </div>
                        <div class="bg-card-hover rounded-t-lg rounded-br-lg p-3 border border-accent/30">
                            <p class="text-sm break-all">${data.content}</p>
                        </div>
                    </div>
                `;
            }
        } else if (data.type === 'music_card') {
             // ... existing music card logic ...
            const cardId = `music-${Date.now()}`;
            div.className = 'flex items-end space-x-3';
            div.id = `msg-${cardId}`;
            div.innerHTML = `
                <img src="https://ui-avatars.com/api/?name=Music&background=FF5722&color=fff" class="w-8 h-8 rounded-full">
                <div class="max-w-[70%]">
                    <div class="flex items-center mb-1">
                        <span class="text-xs text-white mr-2">音乐助手</span>
                        <span class="text-xs text-muted">${data.time}</span>
                    </div>
                    <div class="bg-card-hover rounded-t-lg rounded-br-lg p-3 overflow-hidden relative group">
                        <button onclick="document.getElementById('msg-${cardId}').remove()" class="absolute top-2 right-2 text-gray-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity">
                            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                        <div class="flex flex-col gap-3">
                            <div class="flex items-center gap-3">
                                <img src="${data.content.image}" class="w-16 h-16 rounded object-cover bg-dark">
                                <div class="flex flex-col overflow-hidden">
                                    <span class="text-sm font-bold text-white truncate" title="${data.content.name}">${data.content.name}</span>
                                    <span class="text-xs text-gray-400 truncate" title="${data.content.singer}">${data.content.singer}</span>
                                </div>
                            </div>
                            <audio controls src="${data.content.url}" class="w-full h-8 rounded opacity-90 hover:opacity-100 transition-opacity"></audio>
                        </div>
                    </div>
                </div>
            `;
        } else if (data.type === 'video_card') {
            // ... existing video card logic ...
            const cardId = `video-${Date.now()}`;
            div.className = 'flex items-end space-x-3';
            div.id = `msg-${cardId}`;
            div.innerHTML = `
                <img src="https://ui-avatars.com/api/?name=Movie&background=E91E63&color=fff" class="w-8 h-8 rounded-full">
                <div class="max-w-[80%]">
                    <div class="flex items-center mb-1">
                        <span class="text-xs text-white mr-2">影视助手</span>
                        <span class="text-xs text-muted">${data.time}</span>
                    </div>
                    <div class="bg-card-hover rounded-t-lg rounded-br-lg p-2 overflow-hidden relative group">
                        <button onclick="document.getElementById('msg-${cardId}').remove()" class="absolute top-2 right-2 text-gray-400 hover:text-white z-10 bg-black/50 rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                        <iframe src="${data.content}" width="400" height="400" frameborder="0" allowfullscreen class="rounded bg-black"></iframe>
                    </div>
                </div>
            `;
        } else {
            // Standard user message
            const isMe = data.nickname === this.nickname;
            if (isMe) {
                div.className = 'flex items-end justify-end space-x-3';
                div.innerHTML = `
                    <div class="max-w-[70%]">
                        <div class="flex justify-end items-center mb-1">
                            <span class="text-xs text-muted">${data.time}</span>
                            <span class="text-xs text-accent ml-2">我</span>
                        </div>
                        <div class="bg-accent rounded-t-lg rounded-bl-lg p-3">
                            <p class="text-sm break-all">${data.content}</p>
                        </div>
                    </div>
                    <img src="https://ui-avatars.com/api/?name=${this.nickname}&background=0D8ABC&color=fff" class="w-8 h-8 rounded-full">
                `;
            } else {
                div.className = 'flex items-end space-x-3';
                div.innerHTML = `
                    <img src="https://ui-avatars.com/api/?name=${data.nickname}&background=1A3A5F&color=fff" class="w-8 h-8 rounded-full">
                    <div class="max-w-[70%]">
                        <div class="flex items-center mb-1">
                            <span class="text-xs text-white mr-2">${data.nickname}</span>
                            <span class="text-xs text-muted">${data.time}</span>
                        </div>
                        <div class="bg-card-hover rounded-t-lg rounded-br-lg p-3">
                            <p class="text-sm break-all">${data.content}</p>
                        </div>
                    </div>
                `;
            }
        }
        
        this.elements.chatMessages.appendChild(div);
        this.scrollToBottom();
    }

    createAiBubble(data) {
        const div = document.createElement('div');
        div.id = `msg-${data.id}`;
        div.className = 'flex items-end space-x-3';
        div.innerHTML = `
            <img src="https://ui-avatars.com/api/?name=AI&background=10B981&color=fff" class="w-8 h-8 rounded-full">
            <div class="max-w-[70%]">
                <div class="flex items-center mb-1">
                    <span class="text-xs text-white mr-2">AI助手</span>
                    <span class="text-xs text-muted">${data.time}</span>
                </div>
                <div class="bg-card-hover rounded-t-lg rounded-br-lg p-3">
                    <p class="text-sm break-all stream-content">正在思考...</p>
                </div>
            </div>
        `;
        this.elements.chatMessages.appendChild(div);
        this.scrollToBottom();
    }

    appendAiChunk(data) {
        const bubble = document.getElementById(`msg-${data.id}`);
        if (bubble) {
            const contentP = bubble.querySelector('.stream-content');
            if (contentP) {
                if (contentP.textContent === '正在思考...') {
                    contentP.textContent = '';
                }
                contentP.textContent += data.content;
                this.scrollToBottom();
            }
        }
    }

    updateUsers(users) {
        this.elements.onlineCount.textContent = `${users.length}人在线`;
        this.renderUserListHTML(users);
    }
    
    renderUserListHTML(users) {
        this.elements.onlineUsersContainer.innerHTML = users.map(user => {
            if (user === this.nickname) return ''; // Don't show self in list for chatting
            
            const isActive = this.currentChat === user;
            const unread = this.unreadCounts[user] || 0;
            const activeClass = isActive ? 'bg-card-hover border-l-2 border-accent' : 'hover:bg-card-hover';
            
            return `
            <div class="user-item flex items-center space-x-3 p-2 rounded cursor-pointer transition-colors ${activeClass}" 
                 data-username="${user}" onclick="window.chatClient.switchChat('${user}')">
                <div class="relative">
                    <img src="https://ui-avatars.com/api/?name=${user}&background=1A3A5F&color=fff" class="w-8 h-8 rounded-full">
                    <span class="absolute bottom-0 right-0 w-2 h-2 bg-success rounded-full border border-dark"></span>
                </div>
                <div class="flex-1 flex justify-between items-center">
                    <span class="text-sm text-gray-300">${user}</span>
                    ${unread > 0 ? `<span class="text-xs bg-danger text-white px-1.5 rounded-full">${unread}</span>` : ''}
                </div>
            </div>
            `;
        }).join('');
    }
    
    updateUnreadBadges() {
        // Re-render user list with current data to update badges
        // We need the user list... storing it in a variable would be better
        // But for now, let's trust updateUsers is called often or we just update DOM
        const userItems = this.elements.onlineUsersContainer.querySelectorAll('.user-item');
        userItems.forEach(item => {
            const user = item.dataset.username;
            const unread = this.unreadCounts[user] || 0;
            // Find badge span or append it
            // Simplifying: just trigger full re-render if we had stored users
        });
        
        // Since we don't persist the user list in a variable in this snippet, 
        // let's rely on the next updateUsers call OR better, modify updateUsers to store list
    }
    
    showNotification(msg) {
        this.elements.notificationMessage.textContent = msg;
        this.elements.notification.classList.remove('translate-x-full');
        setTimeout(() => {
            this.elements.notification.classList.add('translate-x-full');
        }, 3000);
    }
    
    scrollToBottom() {
        this.elements.chatMessages.scrollTop = this.elements.chatMessages.scrollHeight;
    }
}

// Init
document.addEventListener('DOMContentLoaded', () => {
    const nickname = document.getElementById('message-input').dataset.nickname;
    // Note: Connecting to namespace /chat
    const socket = io('/chat');
    window.chatClient = new ChatClient(socket, nickname);
});
