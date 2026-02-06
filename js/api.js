/**
 * Dify API 调用封装模块
 */

// Dify Console API 基础路径（管理后台API）
const CONSOLE_API_BASE = '/console/api';
// Dify Service API 基础路径（服务API，需要 API Key）
const SERVICE_API_BASE = '/v1';

// 工具函数：获取cookie
function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
    return null;
}

// API响应工具函数
async function handleResponse(response) {
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
        const data = await response.json();
        console.log('API响应:', response.status, data);

        if (data.code && data.code !== 0) {
            throw new Error(data.message || '请求失败');
        }

        if (data.result === 'fail') {
            throw new Error(data.data || '请求失败');
        }

        return data;
    } else {
        const text = await response.text();
        console.log('非JSON响应:', response.status, text);
        throw new Error(`HTTP ${response.status}: ${text}`);
    }
}

// 认证模块 - 使用 Cookie-based 认证
// Dify 使用 HTTP-only Cookie，JavaScript 无法读取，但浏览器会自动发送
const Auth = {
    // 登录
    async login(email, password) {
        // 密码Base64编码
        const encodedPassword = btoa(password);

        console.log('发送登录请求...');

        const response = await fetch(`${CONSOLE_API_BASE}/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({ email, password: encodedPassword }),
            credentials: 'include'  // 重要：包含cookie
        });

        const data = await handleResponse(response);
        console.log('登录响应:', data);

        // Dify 使用 HTTP-only Cookie，无法通过 JS 读取
        // 但浏览器会自动在后续请求中携带 Cookie
        // 我们只需要记录登录状态

        if (data.result !== 'success') {
            throw new Error(data.data || '登录失败');
        }

        // 标记已登录（实际认证通过 Cookie）
        localStorage.setItem('is_logged_in', 'true');
        localStorage.setItem('user_email', email);

        // 获取用户信息
        try {
            const profileResponse = await fetch(`${CONSOLE_API_BASE}/account/profile`, {
                credentials: 'include'  // 使用 Cookie 认证
            });

            if (profileResponse.ok) {
                const profileData = await profileResponse.json();
                localStorage.setItem('user_name', profileData.name || profileData.data?.name || email);
            }
        } catch (e) {
            console.warn('获取用户信息失败:', e);
            localStorage.setItem('user_name', email);
        }

        return data;
    },

    // 检查是否已登录（通过尝试获取用户信息来验证）
    isLoggedIn() {
        return localStorage.getItem('is_logged_in') === 'true';
    },

    // 验证登录状态（异步检查服务器）
    async checkLoginStatus() {
        try {
            const response = await fetch(`${CONSOLE_API_BASE}/account/profile`, {
                credentials: 'include'
            });
            if (response.ok) {
                const data = await response.json();
                localStorage.setItem('is_logged_in', 'true');
                localStorage.setItem('user_name', data.name || data.data?.name || '用户');
                return true;
            } else {
                this.clearSession();
                return false;
            }
        } catch (e) {
            console.error('检查登录状态失败:', e);
            return false;
        }
    },

    // 登出
    async logout() {
        try {
            await fetch(`${CONSOLE_API_BASE}/logout`, {
                method: 'POST',
                credentials: 'include'
            });
        } catch (e) {
            console.warn('登出请求失败:', e);
        }
        this.clearSession();
        window.location.href = 'login.html';
    },

    // 清除本地会话
    clearSession() {
        localStorage.removeItem('is_logged_in');
        localStorage.removeItem('user_email');
        localStorage.removeItem('user_name');
    },

    // 获取用户名
    getUserName() {
        return localStorage.getItem('user_name') || '用户';
    },

    // 获取请求头（包含 CSRF Token）
    getHeaders() {
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };

        // 从 Cookie 获取 CSRF Token 并添加到 Header
        const csrfToken = getCookie('csrf_token');
        if (csrfToken) {
            headers['X-CSRF-Token'] = csrfToken;
        }

        return headers;
    }
};

// 知识库模块 - 使用 Cookie 认证
const DatasetAPI = {
    // 获取知识库列表
    async getList() {
        const response = await fetch(`${CONSOLE_API_BASE}/datasets`, {
            method: 'GET',
            headers: Auth.getHeaders(),
            credentials: 'include'
        });
        return handleResponse(response);
    },

    // 创建知识库
    async create(name, description = '') {
        const response = await fetch(`${CONSOLE_API_BASE}/datasets`, {
            method: 'POST',
            headers: Auth.getHeaders(),
            credentials: 'include',
            body: JSON.stringify({
                name,
                description,
                permission: 'only_me',
                indexing_technique: 'high_quality'
            })
        });
        return handleResponse(response);
    },

    // 删除知识库
    async delete(datasetId) {
        const response = await fetch(`${CONSOLE_API_BASE}/datasets/${datasetId}`, {
            method: 'DELETE',
            headers: Auth.getHeaders(),
            credentials: 'include'
        });
        return handleResponse(response);
    },

    // 上传文档到知识库
    async uploadDocument(datasetId, file) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('indexing_technique', 'high_quality');

        const response = await fetch(`${CONSOLE_API_BASE}/datasets/${datasetId}/document/create-by-file`, {
            method: 'POST',
            headers: {
                'X-CSRF-Token': getCookie('csrf_token') // 只添加 CSRF token，不添加 Content-Type (FormData 会自动设置 multipart/form-data)
            },
            credentials: 'include',
            body: formData
        });
        return handleResponse(response);
    },

    // 获取知识库文档列表
    async getDocuments(datasetId) {
        const response = await fetch(`${CONSOLE_API_BASE}/datasets/${datasetId}/documents`, {
            method: 'GET',
            headers: Auth.getHeaders(),
            credentials: 'include'
        });
        return handleResponse(response);
    },

    // 删除文档
    async deleteDocument(datasetId, documentId) {
        const response = await fetch(`${CONSOLE_API_BASE}/datasets/${datasetId}/documents/${documentId}`, {
            method: 'DELETE',
            headers: Auth.getHeaders(),
            credentials: 'include'
        });
        return handleResponse(response);
    }
};

// 应用模块 - 使用 Cookie 认证
const AppAPI = {
    // 获取应用列表
    async getList() {
        const response = await fetch(`${CONSOLE_API_BASE}/apps`, {
            method: 'GET',
            headers: Auth.getHeaders(),
            credentials: 'include'
        });
        return handleResponse(response);
    },

    // 创建聊天应用
    async createChatApp(name) {
        const response = await fetch(`${CONSOLE_API_BASE}/apps`, {
            method: 'POST',
            headers: Auth.getHeaders(),
            credentials: 'include',
            body: JSON.stringify({
                name,
                mode: 'chat',
                icon: '🤖'
            })
        });
        return handleResponse(response);
    },

    // 发送聊天消息（流式）
    async sendChatMessage(appId, query, datasetIds = [], conversationId = '') {
        const response = await fetch(`${CONSOLE_API_BASE}/apps/${appId}/chat-messages`, {
            method: 'POST',
            headers: Auth.getHeaders(),
            credentials: 'include',
            body: JSON.stringify({
                inputs: {},
                query,
                response_mode: 'streaming',
                conversation_id: conversationId,
                dataset_ids: datasetIds,
                files: []
            })
        });
        return response;
    },

    // 获取对话历史
    async getConversations(appId, page = 1, limit = 20) {
        const response = await fetch(`${CONSOLE_API_BASE}/conversations?app_id=${appId}&page=${page}&limit=${limit}`, {
            method: 'GET',
            headers: Auth.getHeaders(),
            credentials: 'include'
        });
        return handleResponse(response);
    },

    // 获取指定对话的消息
    async getMessages(conversationId) {
        const response = await fetch(`${CONSOLE_API_BASE}/messages?conversation_id=${conversationId}`, {
            method: 'GET',
            headers: Auth.getHeaders(),
            credentials: 'include'
        });
        return handleResponse(response);
    }
};

// 工具函数
const Utils = {
    // 显示提示消息
    showToast(message, type = 'info') {
        const container = document.getElementById('toast-container') || this.createToastContainer();
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        setTimeout(() => toast.remove(), 3000);
    },

    createToastContainer() {
        const container = document.createElement('div');
        container.id = 'toast-container';
        container.style.cssText = 'position: fixed; top: 20px; right: 20px; z-index: 9999;';
        document.body.appendChild(container);
        return container;
    },

    // 格式化时间
    formatTime(date) {
        return new Date(date).toLocaleString('zh-CN');
    },

    // 跳转到登录页（如果未登录）
    requireAuth() {
        if (!Auth.isLoggedIn()) {
            window.location.href = 'login.html';
            return false;
        }
        return true;
    }
};

// 导出模块
window.Auth = Auth;
window.DatasetAPI = DatasetAPI;
window.AppAPI = AppAPI;
window.Utils = Utils;
