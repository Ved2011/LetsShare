const urlParams = new URLSearchParams(window.location.search);
const communityId = urlParams.get('id');

if (!communityId) {
    window.location.href = 'user_Dashboard.html';
}

const chatBox = document.getElementById('chatBox');
const chatInput = document.getElementById('chatInput');
const sendChatBtn = document.getElementById('sendChatBtn');
const communityItemsGrid = document.getElementById('communityItemsGrid');
const communityHomeSearch = document.getElementById('communityHomeSearch');
const memberSearchResults = document.getElementById('memberSearchResults');
const membersGrid = document.getElementById('membersGrid');

let currentCommunity = null;
let allCommunityItems = [];
let allCommunityMembers = [];

function openCommunityManagement() {
    // Keep navigation relative to the currently served app, rather than
    // baking the development server's host into the destination.
    const destination = new URL('communities.html', window.location.href);
    destination.searchParams.set('id', communityId);
    destination.hash = 'adminManagementSection';
    window.location.assign(destination.href);
}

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
            const manageButton = document.getElementById('manageCommunityBtn');
            const isCommunityAdmin = currentCommunity.is_current_user_admin === true || currentCommunity.is_current_user_admin === 'true';
            if (manageButton && isCommunityAdmin) {
                manageButton.style.display = 'inline-flex';
                manageButton.onclick = openCommunityManagement;
            }
            const heroManageButton = document.getElementById('manageCommunityHeroBtn');
            if (heroManageButton && isCommunityAdmin) {
                heroManageButton.style.display = 'inline-flex';
                heroManageButton.onclick = openCommunityManagement;
            }
            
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
                    ${msg.message}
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
    if (!message) return;

    const token = localStorage.getItem('token');
    try {
        const res = await fetch(`/api/communities/${communityId}/chat`, {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ message })
        });
        if (res.ok) {
            chatInput.value = '';
            loadChatMessages();
        }
    } catch (err) {
        console.error('Error sending message:', err);
    }
}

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
