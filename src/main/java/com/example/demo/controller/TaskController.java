package com.example.demo.controller;

import com.example.demo.model.Task;
import com.example.demo.repository.TaskRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    @Autowired
    private TaskRepository taskRepository;

    // --- REST Endpoints for Initial State and standard CRUD ---
    
    @GetMapping
    public List<Task> getAllTasks() {
        return taskRepository.findAll();
    }

    @PostMapping
    public Task createTask(@RequestBody Task task) {
        if (task.getStatus() == null) {
            task.setStatus("TODO");
        }
        return taskRepository.save(task);
    }
    
    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteTask(@PathVariable Long id) {
        return taskRepository.findById(id).map(task -> {
            taskRepository.delete(task);
            return ResponseEntity.ok().build();
        }).orElse(ResponseEntity.notFound().build());
    }

    // --- WebSocket Endpoints for Real-Time Syncing ---
    
    /**
     * When a client sends a message to /app/task.update, this method is invoked.
     * The updated task is then broadcast to all subscribers on /topic/tasks.
     */
    @MessageMapping("/task.update")
    @SendTo("/topic/tasks")
    public Task updateTaskStatus(Task updatedTask) {
        Task existingTask = taskRepository.findById(updatedTask.getId()).orElse(null);
        if (existingTask != null) {
            existingTask.setStatus(updatedTask.getStatus());
            existingTask.setTitle(updatedTask.getTitle());
            existingTask.setDescription(updatedTask.getDescription());
            return taskRepository.save(existingTask);
        }
        return null;
    }
    
    /**
     * Optional message mapping for newly created tasks to be broadcast.
     * Alternatively, tasks can just be fetched via REST on load, 
     * but broadcasting creation allows tabs to see new tasks instantly.
     */
    @MessageMapping("/task.create")
    @SendTo("/topic/tasks.new")
    public Task broadcastNewTask(Task newTask) {
        return newTask;
    }
    
    @MessageMapping("/task.delete")
    @SendTo("/topic/tasks.delete")
    public Long broadcastDeleteTask(Long taskId) {
        return taskId;
    }
}
