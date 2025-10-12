/**
 * LRU (Least Recently Used) Cache implementation.
 * Maintains a fixed-size cache, removing least recently used items when capacity is exceeded.
 */

class LRUNode {
    constructor(key, value) {
        this.key = key;
        this.value = value;
        this.prev = null;
        this.next = null;
    }
}

export class LRUCache {
    constructor(capacity) {
        if (!Number.isInteger(capacity) || capacity <= 0) {
            throw new Error('Capacity must be a positive integer');
        }
        
        this.capacity = capacity;
        this.cache = new Map();
        
        // Dummy head and tail nodes for easier linked list operations
        this.head = new LRUNode(null, null);
        this.tail = new LRUNode(null, null);
        this.head.next = this.tail;
        this.tail.prev = this.head;
    }

    /**
     * Get the value for a key and mark it as most recently used
     * @param {string} key - The key to look up
     * @returns {*} The value, or undefined if not found
     */
    get(key) {
        const node = this.cache.get(key);
        if (!node) return undefined;
        
        // Move to front
        this.removeNode(node);
        this.addToFront(node);
        
        return node.value;
    }

    /**
     * Set a value for a key and mark it as most recently used
     * @param {string} key - The key to store
     * @param {*} value - The value to cache
     */
    set(key, value) {
        const existingNode = this.cache.get(key);
        
        if (existingNode) {
            // Update existing node
            existingNode.value = value;
            this.removeNode(existingNode);
            this.addToFront(existingNode);
        } else {
            // Create new node
            const newNode = new LRUNode(key, value);
            
            // If at capacity, remove least recently used
            if (this.cache.size >= this.capacity) {
                const lru = this.tail.prev;
                this.removeNode(lru);
                this.cache.delete(lru.key);
            }
            
            this.cache.set(key, newNode);
            this.addToFront(newNode);
        }
    }

    /**
     * Remove a node from the doubly linked list
     * @private
     */
    removeNode(node) {
        const prev = node.prev;
        const next = node.next;
        prev.next = next;
        next.prev = prev;
    }

    /**
     * Add a node to the front of the doubly linked list
     * @private
     */
    addToFront(node) {
        node.prev = this.head;
        node.next = this.head.next;
        this.head.next.prev = node;
        this.head.next = node;
    }

    /**
     * Get the number of items in the cache
     * @returns {number} Current number of items
     */
    get size() {
        return this.cache.size;
    }

    /**
     * Get the maximum capacity of the cache
     * @returns {number} Maximum capacity
     */
    get maxSize() {
        return this.capacity;
    }

    /**
     * Remove all items from the cache
     */
    clear() {
        this.cache.clear();
        this.head.next = this.tail;
        this.tail.prev = this.head;
    }

    /**
     * Check if a key exists in the cache
     * @param {string} key - The key to check
     * @returns {boolean} True if the key exists
     */
    has(key) {
        return this.cache.has(key);
    }

    /**
     * Delete a specific key from the cache
     * @param {string} key - The key to delete
     * @returns {boolean} True if the key was found and deleted
     */
    delete(key) {
        const node = this.cache.get(key);
        if (!node) return false;
        
        this.removeNode(node);
        this.cache.delete(key);
        return true;
    }
}