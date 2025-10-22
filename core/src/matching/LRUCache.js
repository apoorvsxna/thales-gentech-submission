/**
 * LRU (Least Recently Used) Cache implementation.
 * Maintains fixed-size cache, evicting least recently used items when full.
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
    /**
     * Creates a new LRU cache.
     * @param {number} capacity - Maximum number of items to cache
     * @throws {Error} If capacity is not a positive integer
     */
    constructor(capacity) {
        if (!Number.isInteger(capacity) || capacity <= 0) {
            throw new Error('Capacity must be a positive integer');
        }
        
        this.capacity = capacity;
        this.cache = new Map();
        
        // Dummy head and tail for easier operations
        this.head = new LRUNode(null, null);
        this.tail = new LRUNode(null, null);
        this.head.next = this.tail;
        this.tail.prev = this.head;
    }

    /**
     * Gets value for a key and marks it as most recently used.
     * @param {string} key - Key to look up
     * @returns {*} Value or undefined if not found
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
     * Sets value for a key and marks it as most recently used.
     * @param {string} key - Key to store
     * @param {*} value - Value to cache
     */
    set(key, value) {
        const existingNode = this.cache.get(key);
        
        if (existingNode) {
            existingNode.value = value;
            this.removeNode(existingNode);
            this.addToFront(existingNode);
        } else {
            const newNode = new LRUNode(key, value);
            
            // Evict LRU item if at capacity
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
     * Removes all items from cache.
     */
    clear() {
        this.cache.clear();
        this.head.next = this.tail;
        this.tail.prev = this.head;
    }

    /**
     * Gets current number of cached items.
     * @returns {number} Current cache size
     */
    get size() {
        return this.cache.size;
    }

    /**
     * Checks if key exists in cache.
     * @param {string} key - Key to check
     * @returns {boolean} True if key exists
     */
    has(key) {
        return this.cache.has(key);
    }

    /**
     * Deletes a key from cache.
     * @param {string} key - Key to delete
     * @returns {boolean} True if key was deleted
     */
    delete(key) {
        const node = this.cache.get(key);
        if (!node) return false;
        
        this.removeNode(node);
        this.cache.delete(key);
        return true;
    }

    /**
     * @private
     */
    removeNode(node) {
        const prev = node.prev;
        const next = node.next;
        prev.next = next;
        next.prev = prev;
    }

    /**
     * @private
     */
    addToFront(node) {
        node.prev = this.head;
        node.next = this.head.next;
        this.head.next.prev = node;
        this.head.next = node;
    }
}
