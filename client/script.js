document.addEventListener('DOMContentLoaded', () => {
    const uploadForm = document.getElementById('uploadForm');
    const fileInput = document.getElementById('fileInput');
    const dropZone = document.getElementById('drop-zone');
    const uploadStatus = document.getElementById('upload-status');
    const fileList = document.getElementById('file-list');
    const chatForm = document.getElementById('chat-form');
    const questionInput = document.getElementById('question-input');
    const chatBox = document.getElementById('chat-box');
    const filePreviewContainer = document.getElementById('file-preview-container');
    const filePreview = document.getElementById('file-preview');

    let activeFileId = null;
    const API_URL = 'http://localhost:3000';

    // --- Drag and Drop Logic (No changes) ---
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('border-cyan-400'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('border-cyan-400'));
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('border-cyan-400');
        if (e.dataTransfer.files.length) {
            fileInput.files = e.dataTransfer.files;
            displayFileName(e.dataTransfer.files[0]);
        }
    });
    fileInput.addEventListener('change', () => { if (fileInput.files.length) displayFileName(fileInput.files[0]); });
    function displayFileName(file) { dropZone.innerHTML = `<p class="text-gray-300">Selected: ${file.name}</p>`; }

    // --- File Upload ---
    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = fileInput.files[0];
        if (!file) { showStatus('Please select a file first.', 'red'); return; }
        const formData = new FormData();
        formData.append('file', file);
        showStatus('Uploading and analyzing...', 'blue');
        try {
            const response = await fetch(`${API_URL}/upload`, { method: 'POST', body: formData });
            if (!response.ok) throw new Error((await response.json()).message || 'File upload failed');
            const result = await response.json();
            showStatus('File uploaded successfully!', 'green');
            dropZone.innerHTML = `<p class="text-gray-400">Drag & drop a file here, or click to select</p>`;
            fetchFiles();
            selectFile(result.fileId);
        } catch (error) {
            showStatus(`Error: ${error.message}`, 'red');
            console.error('Upload Error:', error);
        }
    });

    // --- File List and Selection ---
    async function fetchFiles() {
        try {
            const response = await fetch(`${API_URL}/files`);
            if (!response.ok) throw new Error('Could not fetch file list.');
            const files = await response.json();
            fileList.innerHTML = '';
            if (files.length === 0) {
                fileList.innerHTML = `<p class="text-gray-500">No files uploaded yet.</p>`;
            } else {
                files.forEach(file => {
                    const fileElement = document.createElement('div');
                    fileElement.className = 'file-item bg-gray-700 p-3 rounded-lg flex justify-between items-center';
                    fileElement.dataset.fileId = file.fileId;
                    fileElement.innerHTML = `
                        <div class="flex-grow truncate pr-4 cursor-pointer file-name-container">
                            <span class="truncate">${file.fileName}</span>
                        </div>
                        <div class="flex-shrink-0">
                            <a href="${API_URL}/download/${file.fileId}" download class="download-btn text-cyan-400 hover:text-cyan-300 mr-3" title="Download">
                                <i class="fas fa-download"></i>
                            </a>
                            <button class="delete-btn text-red-500 hover:text-red-400" title="Delete">
                                <i class="fas fa-trash-alt"></i>
                            </button>
                        </div>
                    `;
                    fileList.appendChild(fileElement);
                });
            }
        } catch (error) {
            console.error('Fetch Files Error:', error);
            fileList.innerHTML = `<p class="text-red-400">Could not load files.</p>`;
        }
    }

    // --- Event Delegation for File List Actions ---
    fileList.addEventListener('click', (e) => {
        const fileItem = e.target.closest('.file-item');
        if (!fileItem) return;

        const fileId = fileItem.dataset.fileId;
        
        // Handle Delete Button Click
        if (e.target.closest('.delete-btn')) {
            handleDelete(fileId, fileItem);
        } 
        // Handle File Selection (click on the name area)
        else if (e.target.closest('.file-name-container')) {
            selectFile(fileId);
        }
    });
    
    // --- Delete Logic ---
    async function handleDelete(fileId, fileElement) {
        if (confirm('Are you sure you want to delete this file? This action cannot be undone.')) {
            try {
                const response = await fetch(`${API_URL}/delete/${fileId}`, { method: 'DELETE' });
                if (!response.ok) throw new Error((await response.json()).message || 'Failed to delete file.');
                
                // Animate and remove the element
                fileElement.style.transition = 'opacity 0.5s';
                fileElement.style.opacity = '0';
                setTimeout(() => {
                    fileElement.remove();
                    if (fileList.children.length === 0) {
                        fileList.innerHTML = `<p class="text-gray-500">No files uploaded yet.</p>`;
                    }
                }, 500);

                // If the deleted file was the active one, clear the chat
                if (activeFileId === fileId) {
                    activeFileId = null;
                    clearChat();
                    addMessageToChat('AI', 'File deleted. Please select another file.');
                    filePreviewContainer.classList.add('hidden');
                }

            } catch (error) {
                console.error('Delete Error:', error);
                alert(`Error deleting file: ${error.message}`);
            }
        }
    }

    function selectFile(fileId) {
        activeFileId = fileId;
        document.querySelectorAll('.file-item').forEach(item => {
            item.classList.toggle('bg-cyan-800', item.dataset.fileId === fileId);
        });
        clearChat();
        addMessageToChat('AI', 'File selected. What would you like to know?');
        showPreview(fileId);
    }
    
    async function showPreview(fileId) {
        try {
            const response = await fetch(`${API_URL}/files`);
            const files = await response.json();
            const file = files.find(f => f.fileId === fileId);
            if (file && file.mimeType.startsWith('image/')) {
                filePreview.innerHTML = `<img src="${file.url}" alt="File preview" class="max-w-full h-auto rounded-lg">`;
                filePreviewContainer.classList.remove('hidden');
            } else {
                filePreviewContainer.classList.add('hidden');
            }
        } catch (error) {
            console.error("Preview error:", error);
            filePreviewContainer.classList.add('hidden');
        }
    }

    // --- Chat Logic (No changes) ---
    chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const question = questionInput.value.trim();
        if (!question) return;
        if (!activeFileId) { addMessageToChat('AI', 'Please select a file first.'); return; }
        addMessageToChat('You', question);
        questionInput.value = '';
        try {
            const response = await fetch(`${API_URL}/ask`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question, fileId: activeFileId }),
            });
            if (!response.ok) throw new Error((await response.json()).message || 'Failed to get answer');
            const result = await response.json();
            addMessageToChat('AI', result.answer);
        } catch (error) {
            addMessageToChat('AI', `Sorry, I couldn't get an answer. Error: ${error.message}`);
            console.error('Chat Error:', error);
        }
    });

    function addMessageToChat(sender, message) {
        const messageElement = document.createElement('div');
        messageElement.className = sender === 'AI' ? 'ai-message' : 'user-message';
        messageElement.textContent = message;
        chatBox.appendChild(messageElement);
        chatBox.scrollTop = chatBox.scrollHeight;
    }
    
    function clearChat() { chatBox.innerHTML = ''; }
    function showStatus(message, color) { uploadStatus.textContent = message; uploadStatus.className = `text-center text-${color}-400`; }

    // Initial load
    fetchFiles();
});
