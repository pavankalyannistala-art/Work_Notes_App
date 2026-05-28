let stompClient = null;

// Connect to the WebSocket endpoint on app load
function connect() {
    // We connect to the '/ws' endpoint defined in WebSocketConfig
    const socket = new SockJS('/ws');
    stompClient = Stomp.over(socket);
    
    // Disable debug logging in console for cleaner output
    stompClient.debug = null;

    stompClient.connect({}, function (frame) {
        console.log('Connected: ' + frame);
        
        // Subscribe to topic where standard task updates are broadcast
        stompClient.subscribe('/topic/tasks', function (message) {
            const task = JSON.parse(message.body);
            updateTaskOnBoard(task);
        });

        // Subscribe to additions
        stompClient.subscribe('/topic/tasks.new', function (message) {
            const task = JSON.parse(message.body);
            // check if we already have it to avoid duplicates
            if (!document.getElementById(`task-${task.id}`)) {
                renderTask(task);
            }
        });

        // Subscribe to deletions
        stompClient.subscribe('/topic/tasks.delete', function (message) {
            const taskId = message.body;
            removeTaskFromBoard(taskId);
        });
    });
}

// Fetch initial data via REST API
async function fetchTasks() {
    try {
        const response = await fetch('/api/tasks');
        const tasks = await response.json();
        tasks.forEach(task => renderTask(task));
    } catch (error) {
        console.error("Error fetching tasks:", error);
    }
}

// DOM Elements
const taskTemplate = document.getElementById('task-template');
const columns = {
    'TODO': document.querySelector('#column-TODO .column-content'),
    'IN_PROGRESS': document.querySelector('#column-IN_PROGRESS .column-content'),
    'DONE': document.querySelector('#column-DONE .column-content')
};

function updateTaskCounts() {
    ['TODO', 'IN_PROGRESS', 'DONE'].forEach(status => {
        const count = columns[status].querySelectorAll('.task-card').length;
        document.getElementById(`count-${status}`).innerText = count;
    });
}

// Render a single task to the UI
function renderTask(task) {
    // If it already exists, remove it first
    removeTaskFromBoard(task.id);

    const clone = taskTemplate.content.cloneNode(true);
    const card = clone.querySelector('.task-card');
    
    card.id = `task-${task.id}`;
    card.dataset.taskId = task.id;
    card.dataset.status = task.status;
    
    card.querySelector('.task-title').textContent = task.title;
    if(task.description) {
        card.querySelector('.task-desc').textContent = task.description;
    }

    const column = columns[task.status] || columns['TODO'];
    column.appendChild(card);
    updateTaskCounts();
}

function updateTaskOnBoard(task) {
    const existingCard = document.getElementById(`task-${task.id}`);
    if (existingCard) {
        // Only move if status changed or data changed
        if (existingCard.dataset.status !== task.status) {
            renderTask(task);
            // Add a little flash animation for real-time updates
            const newCard = document.getElementById(`task-${task.id}`);
            newCard.style.boxShadow = '0 0 15px var(--accent-blue)';
            setTimeout(() => newCard.style.boxShadow = '', 1000);
        } else {
            // Update title/desc inline
            existingCard.querySelector('.task-title').textContent = task.title;
            const descEl = existingCard.querySelector('.task-desc');
            if(descEl) descEl.textContent = task.description || "";
        }
    } else {
        renderTask(task);
    }
}

function removeTaskFromBoard(taskId) {
    const card = document.getElementById(`task-${taskId}`);
    if (card) {
        card.remove();
        updateTaskCounts();
    }
}

// Drag and Drop Logic
let draggedData = null;

function drag(ev) {
    const card = ev.target.closest('.task-card');
    draggedData = {
        id: card.dataset.taskId,
        title: card.querySelector('.task-title').textContent,
        description: card.querySelector('.task-desc') ? card.querySelector('.task-desc').textContent : "",
        oldStatus: card.dataset.status
    };
    ev.dataTransfer.setData("text", ev.target.id);
    ev.target.classList.add('dragging');
}

function allowDrop(ev) {
    ev.preventDefault();
}

function drop(ev) {
    ev.preventDefault();
    const columnContent = ev.target.closest('.column-content');
    if (!columnContent) return;

    const column = ev.target.closest('.column');
    const newStatus = column.dataset.status;

    const data = ev.dataTransfer.getData("text");
    const element = document.getElementById(data);
    
    if (element) {
        element.classList.remove('dragging');
    }

    if (draggedData && newStatus !== draggedData.oldStatus && element) {
        // Optimistically move the element
        columnContent.appendChild(element);
        element.dataset.status = newStatus;
        updateTaskCounts();

        // Send WebSocket update
        const updatedTask = {
            id: draggedData.id,
            title: draggedData.title,
            description: draggedData.description,
            status: newStatus
        };
        stompClient.send("/app/task.update", {}, JSON.stringify(updatedTask));
    }
}

document.addEventListener('dragend', function(ev) {
    if(ev.target.classList) {
        ev.target.classList.remove('dragging');
    }
});


// UI Actions (New Task Creation)
function openAndFocusNewTaskInput() {
    const container = document.getElementById('new-task-container');
    container.classList.remove('hidden');
    document.getElementById('new-task-title').focus();
}

function closeNewTaskInput() {
    document.getElementById('new-task-container').classList.add('hidden');
    document.getElementById('new-task-title').value = '';
}

async function submitNewTask() {
    const titleInput = document.getElementById('new-task-title');
    const title = titleInput.value.trim();
    if (!title) return;

    const newTask = {
        title: title,
        description: "",
        status: "TODO"
    };

    try {
        const response = await fetch('/api/tasks', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(newTask)
        });
        
        if (response.ok) {
            const savedTask = await response.json();
            // Publish newly created task so other users see it immediately
            stompClient.send("/app/task.create", {}, JSON.stringify(savedTask));
            renderTask(savedTask);
            closeNewTaskInput();
        }
    } catch (err) {
        console.error("Failed to create task", err);
    }
}

// Enter key submit handling
document.getElementById('new-task-title').addEventListener('keypress', function (e) {
    if (e.key === 'Enter') {
        submitNewTask();
    }
});

async function deleteTask(ev) {
    ev.stopPropagation(); // prevent dragging
    const card = ev.target.closest('.task-card');
    const taskId = card.dataset.taskId;
    
    if(confirm('Are you sure you want to delete this task?')) {
        try {
            await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
            stompClient.send("/app/task.delete", {}, taskId);
            removeTaskFromBoard(taskId);
        } catch (err) {
            console.error(err);
        }
    }
}

// Initialization
window.onload = function() {
    fetchTasks();
    connect();
};
