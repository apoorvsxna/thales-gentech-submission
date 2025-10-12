import Parser from 'tree-sitter';
import JavaScript from 'tree-sitter-javascript';
import crypto from 'crypto';
import { LRUCache } from './LRUCache.js';

/**
 * A utility class for parsing, formatting, and traversing JavaScript syntax trees.
 * Includes optimizations for caching and node type indexing.
 */
export class TreeUtility {
    /**
     * Creates a new TreeUtility instance with specified cache size.
     * @param {number} [cacheSize=100] - Maximum size for internal caches
     * @throws {Error} If initialization of parser or caches fails
     */
    constructor(cacheSize = 100) {
        try {
            this.parser = new Parser();
            this.parser.setLanguage(JavaScript);
            // Initialize LRU caches
            this.astCache = new LRUCache(cacheSize);
            this.nodeTypeIndexCache = new LRUCache(cacheSize);
        } catch (error) {
            throw new Error(`Failed to initialize TreeUtility: ${error.message}`);
        }
    }

    /**
     * Generates a unique cache key for given code.
     * @param {string} code - Source code to generate key for
     * @returns {string} SHA-256 hash of the code
     * @private
     */
    generateCacheKey(code) {
        // Using SHA-256 for robust hash
        return crypto
            .createHash('sha256')
            .update(code)
            .digest('hex');
    }

    /**
     * Creates an index of nodes organized by their type.
     * @param {Object} tree - The syntax tree to index
     * @returns {Map<string, Array>} Map of node types to arrays of matching nodes
     * @private
     */
    createNodeTypeIndex(tree) {
        const index = new Map();
        const stack = [tree.rootNode];

        while (stack.length > 0) {
            const node = stack.pop();
            if (!node) continue;

            // Add node to type index
            if (!index.has(node.type)) {
                index.set(node.type, []);
            }
            index.get(node.type).push(node);

            // Add children to stack in reverse order
            for (let i = node.childCount - 1; i >= 0; i--) {
                const child = node.child(i);
                if (child) {
                    stack.push(child);
                }
            }
        }

        return index;
    }

    /**
     * Retrieves all nodes of a specific type from the source code.
     * @param {string} sourceCode - The source code to search
     * @param {string} nodeType - The type of nodes to retrieve
     * @returns {Array} Array of nodes matching the specified type
     */
    getNodesOfType(sourceCode, nodeType) {
        const cacheKey = this.generateCacheKey(sourceCode);

        // Get or create node type index
        let typeIndex = this.nodeTypeIndexCache.get(cacheKey);
        if (!typeIndex) {
            const tree = this.parse(sourceCode);
            typeIndex = this.createNodeTypeIndex(tree);
            this.nodeTypeIndexCache.set(cacheKey, typeIndex);
        }

        return typeIndex.get(nodeType) || [];
    }

    /**
     * Finds the deepest node in a chain of single children.
     * @param {Object} node - The starting node
     * @returns {Object} The deepest single-child node
     */
    getDeepestSingleChild(node) {
        let current = node;
        while (current.childCount === 1) {
            current = current.firstChild;
        }
        return current;
    }

/**
 * Parses source code into a syntax tree with caching.
 * @param {string} code - The source code to parse
 * @param {number} [bufferSize=1048576] - Optional buffer size in bytes
 * @returns {Object} The parsed syntax tree
 * @throws {Error} If parsing fails or input is invalid
 */
parse(code, bufferSize = 1024 * 1024) {
    if (typeof code !== 'string') {
        throw new Error('Invalid input: code must be a string.');
    }

    // Define the options with bufferSize
    const options = {
        bufferSize, // Use the provided bufferSize or default to 1 MB
    };

    try {
        const cacheKey = this.generateCacheKey(code);

        // Check AST cache first
        let tree = this.astCache.get(cacheKey);
        if (tree) {
            return tree;
        }

        // Parse if not in cache with bufferSize option
        tree = this.parser.parse(code, undefined, options);
        if (!tree || typeof tree !== 'object') {
            throw new Error('Parsing failed: invalid syntax tree generated.');
        }

        // Cache the AST
        this.astCache.set(cacheKey, tree);

        return tree;
    } catch (error) {
        throw new Error(`Parsing error: ${error.message}`);
    }
}

    /**
     * Traverses a syntax tree in depth-first order.
     * @param {Object} tree - The syntax tree to traverse
     * @yields {Object} Each node in the tree
     * @throws {Error} If the tree is invalid
     */
    * traverse(tree) {
        if (!tree || !tree.rootNode) {
            throw new Error('Invalid input: tree must be a valid object with a rootNode.');
        }

        const stack = [tree.rootNode];

        while (stack.length > 0) {
            const currentNode = stack.pop();
            if (!currentNode || typeof currentNode !== 'object') {
                continue;
            }

            yield currentNode;

            for (let i = currentNode.childCount - 1; i >= 0; i--) {
                const child = currentNode.child(i);
                if (child) {
                    stack.push(child);
                }
            }
        }
    }


    /**
     * Clears all internal caches.
     */
    clearCache() {
        this.astCache.clear();
        this.nodeTypeIndexCache.clear();
    }

    /**
     * Gets the current size of all caches.
     * @returns {Object} Object containing sizes of each cache
     * @returns {number} .astCache - Size of AST cache
     * @returns {number} .nodeTypeIndex - Size of node type index cache
     */
    getCacheSize() {
        return {
            astCache: this.astCache.size,
            nodeTypeIndex: this.nodeTypeIndexCache.size
        };
    }
}