const urlParams = new URLSearchParams(window.location.search);
const communityId = urlParams.get('id');

if (!communityId) {
    window.location.href = 'user_Dashboard.html';
}

const chatBox = document.getElementById('chatBox');
const chatInput = document.getElementById('chatInput');
const sendChatBtn = document.getElementById('sendChatBtn');
const chatMedia = document.getElementById('chatMedia');
const communityItemsGrid = document.getElementById('communityItemsGrid');
const communityHomeSearch = document.getElementById('communityHomeSearch');
const memberSearchResults = document.getElementById('memberSearchResults');
const membersGrid = document.getElementById('membersGrid');

let currentCommunity = null;
let allCommunityItems = [];
let allCommunityMembers = [];

async function loadCommunityDetails() {
    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`/api/communities/${communityId}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            currentCommunity = await res.json();
            document.getElementById('communityName').textContent = currentCommunity.name;
            document.getElementById('heroCommName').textContent = currentCommunity.name;
            document.getElementById('heroCommAddress').textContent = `📍 ${currentCommunity.address}`;
            document.getElementById('memberCount').textContent = currentCommunity.member_count;
            
            const chatSectionHome = document.getElementById('chatSectionHome');
            const contentWrapper = document.querySelector('.community-content-wrapper');
            
            if (currentCommunity.chat_enabled) {
                if (chatSectionHome) chatSectionHome.style.display = 'block';
                if (contentWrapper) contentWrapper.style.gridTemplateColumns = '1.2fr 0.8fr';
                loadChatMessages();
                setInterval(loadChatMessages, 5000);
            } else {
                if (chatSectionHome) chatSectionHome.style.display = 'none';
                if (contentWrapper) contentWrapper.style.gridTemplateColumns = '1fr';
            }
        } else {
            window.location.href = 'user_Dashboard.html';
        }
    } catch (err) {
        console.error('Error loading community details:', err);
    }
}

async function loadCommunityItems() {
    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`/api/items?community_id=${communityId}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            allCommunityItems = await res.json();
            document.getElementById('itemCount').textContent = allCommunityItems.length;
            displayItems(allCommunityItems);
        }
    } catch (err) {
        console.error('Error loading items:', err);
    }
}

async function loadMembers() {
    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`/api/communities/${communityId}/members`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            allCommunityMembers = await res.json();
        }
    } catch (err) {
        console.error('Error loading members:', err);
    }
}

function displayItems(items) {
    if (items.length === 0) {
        communityItemsGrid.innerHTML = '<p class="empty-state">No items uploaded yet.</p>';
        return;
    }
    communityItemsGrid.innerHTML = items.map(item => `
        <div class="item-square" onclick="window.location.href='item_View.html?id=${item.id}'">
        <img src="${item.imageBase64 || 'assets/untitled.png'}" class="item-image" alt="${item.name}" loading="lazy">
            <div class="item-name">${item.name}</div>
            <div class="item-category">${item.category || 'Miscellaneous'}</div>
            <div style="color: var(--accent); font-weight: 700; margin-top: 0.5rem;">Rs. ${Number(item.price_per_day || 0).toFixed(2)}/day</div>
        </div>
    `).join('');
}

function displayMembers(members) {
    if (members.length === 0) {
        membersGrid.innerHTML = '<p class="empty-state">No members found.</p>';
        return;
    }
    membersGrid.innerHTML = members.map(m => `
        <div style="background: var(--card-bg); border: 1px solid var(--border); padding: 1rem; border-radius: 12px; display: flex; align-items: center; gap: 1rem;">
            <div style="width: 40px; height: 40px; border-radius: 50%; background: var(--accent); color: white; display: flex; align-items: center; justify-content: center; font-weight: bold;">
                ${m.name.charAt(0).toUpperCase()}
            </div>
            <div>
                <h4 style="margin: 0; font-size: 0.9rem;">${m.name}</h4>
                <p style="color: var(--muted); font-size: 0.75rem; margin: 0;">${m.is_admin ? 'Admin' : 'Member'}</p>
            </div>
        </div>
    `).join('');
}

async function loadChatMessages() {
    const token = localStorage.getItem('token');
    const user = JSON.parse(localStorage.getItem('user'));
    try {
        const res = await fetch(`/api/communities/${communityId}/chat`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const messages = await res.json();
            const isAtBottom = chatBox.scrollHeight - chatBox.scrollTop <= chatBox.clientHeight + 10;
            
            chatBox.innerHTML = messages.map(msg => `
                <div class="chat-msg ${msg.user_id === user.id ? 'mine' : 'theirs'}">
                    <span class="msg-info">${msg.user_name} • ${new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                    ${msg.is_pinned ? '📌 ' : ''}${msg.message}
                    ${msg.media_base64 ? (msg.media_type.startsWith('video/') ? `<video controls style="max-width:100%" src="data:${msg.media_type};base64,${msg.media_base64}"></video>` : `<img style="max-width:100%" src="data:${msg.media_type};base64,${msg.media_base64}">`) : ''}
                    <div>${(msg.reactions || []).map(r => `<button onclick="reactToMessage(${msg.id}, '${r.reaction}')">${r.reaction} ${r.count}</button>`).join(' ')} <button onclick="reactToMessage(${msg.id}, '👍')">👍</button> <button onclick="replyToMessage(${msg.id})">Reply</button></div>
                </div>
            `).join('');

            if (isAtBottom) {
                chatBox.scrollTop = chatBox.scrollHeight;
            }
        }
    } catch (err) {
        console.error('Error loading chat:', err);
    }
}

async function sendChatMessage() {
    const message = chatInput.value.trim();
    if (!message && !chatMedia.files.length) return;

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`/api/communities/${communityId}/chat`, {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${token}`,
                
            },
            body: (() => { const data = new FormData(); data.append('message', message); if (chatInput.dataset.parentId) data.append('parentId', chatInput.dataset.parentId); if (chatMedia.files[0]) data.append('media', chatMedia.files[0]); return data; })()
        });
        if (res.ok) {
            chatInput.value = '';
            chatMedia.value = '';
            delete chatInput.dataset.parentId;
            chatInput.placeholder = 'Type a message...';
            loadChatMessages();
        }
    } catch (err) {
        console.error('Error sending message:', err);
    }
}

async function reactToMessage(messageId, reaction) {
    await fetch(`/api/communities/${communityId}/chat/${messageId}/reactions`, { method: 'POST', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reaction }) });
    loadChatMessages();
}
function replyToMessage(messageId) { chatInput.dataset.parentId = messageId; chatInput.placeholder = 'Replying to message…'; chatInput.focus(); }

// Search Logic
communityHomeSearch.addEventListener('input', () => {
    const query = communityHomeSearch.value.trim().toLowerCase();
    
    if (!query) {
        memberSearchResults.classList.add('hidden');
        displayItems(allCommunityItems);
        return;
    }

    // Filter items
    const filteredItems = allCommunityItems.filter(i => 
        i.name.toLowerCase().includes(query) || 
        i.description?.toLowerCase().includes(query)
    );
    displayItems(filteredItems);

    // Filter members
    const filteredMembers = allCommunityMembers.filter(m => 
        m.name.toLowerCase().includes(query) || 
        m.email.toLowerCase().includes(query)
    );
    
    if (filteredMembers.length > 0) {
        memberSearchResults.classList.remove('hidden');
        displayMembers(filteredMembers);
    } else {
        memberSearchResults.classList.add('hidden');
    }
});

sendChatBtn.addEventListener('click', sendChatMessage);
chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendChatMessage();
});

document.addEventListener('DOMContentLoaded', () => {
    const user = localStorage.getItem('user');
    if (!user) {
        window.location.href = 'login.html';
        return;
    }
    loadCommunityDetails();
    loadCommunityItems();
    loadMembers();
});
