import Parser from 'tree-sitter';
import JavaScript from 'tree-sitter-javascript';
import crypto from 'crypto';
import { LRUCache } from './LRUCache.js';

/**
 * Handles parsing of JavaScript source code into Abstract Syntax Trees (AST).
 * Provides caching and efficient node indexing for pattern matching.
 */
export class TreeParser {
    /**
     * Creates a new TreeParser instance.
     * @param {number} [cacheSize=100] - Maximum number of cached parse trees
     */
    constructor(cacheSize = 100) {
        try {
            this.parser = new Parser();
            this.parser.setLanguage(JavaScript);
            this.astCache = new LRUCache(cacheSize);
            this.nodeTypeIndexCache = new LRUCache(cacheSize);
        } catch (error) {
            throw new Error(`Failed to initialize TreeParser: ${error.message}`);
        }
    }

    /**
     * Parses source code into an AST with caching.
     * @param {string} code - Source code to parse
     * @param {number} [bufferSize=1048576] - Parser buffer size in bytes
     * @returns {Object} Parsed syntax tree
     * @throws {Error} If parsing fails or input is invalid
     */
    parse(code, bufferSize = 1024 * 1024) {
        if (typeof code !== 'string') {
            throw new Error('Invalid input: code must be a string');
        }

        const cacheKey = this.generateCacheKey(code);
        
        // Check cache first
        let tree = this.astCache.get(cacheKey);
        if (tree) {
            return tree;
        }

        try {
            tree = this.parser.parse(code, undefined, { bufferSize });
            
            if (!tree || typeof tree !== 'object') {
                throw new Error('Parsing failed: invalid syntax tree generated');
            }

            // Cache the result
            this.astCache.set(cacheKey, tree);
            return tree;
        } catch (error) {
            throw new Error(`Parsing error: ${error.message}`);
        }
    }

    /**
     * Retrieves all nodes of a specific type from source code.
     * @param {string} sourceCode - Source code to search
     * @param {string} nodeType - Type of nodes to retrieve
     * @returns {Array<Object>} Array of matching nodes
     */
    getNodesOfType(sourceCode, nodeType) {
        const cacheKey = this.generateCacheKey(sourceCode);

        // Try to get cached index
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
     * @param {Object} node - Starting node
     * @returns {Object} Deepest single-child node
     */
    getDeepestSingleChild(node) {
        let current = node;
        while (current.childCount === 1) {
            current = current.firstChild;
        }
        return current;
    }

    /**
     * Traverses syntax tree in depth-first order.
     * @param {Object} tree - Syntax tree to traverse
     * @yields {Object} Each node in the tree
     */
    * traverse(tree) {
        if (!tree || !tree.rootNode) {
            throw new Error('Invalid tree: must have a rootNode');
        }

        const stack = [tree.rootNode];

        while (stack.length > 0) {
            const node = stack.pop();
            if (!node) continue;

            yield node;

            // Add children in reverse order for depth-first traversal
            for (let i = node.childCount - 1; i >= 0; i--) {
                const child = node.child(i);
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
     * Gets current cache statistics.
     * @returns {Object} Cache sizes
     */
    getCacheStats() {
        return {
            astCache: this.astCache.size,
            nodeTypeIndex: this.nodeTypeIndexCache.size
        };
    }

    /**
     * Creates an index of nodes by type for efficient lookup.
     * @private
     * @param {Object} tree - Syntax tree to index
     * @returns {Map<string, Array>} Map of node types to nodes
     */
    createNodeTypeIndex(tree) {
        const index = new Map();
        const stack = [tree.rootNode];

        while (stack.length > 0) {
            const node = stack.pop();
            if (!node) continue;

            if (!index.has(node.type)) {
                index.set(node.type, []);
            }
            index.get(node.type).push(node);

            // Add children in reverse order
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
     * Generates unique cache key for code.
     * @private
     * @param {string} code - Source code
     * @returns {string} SHA-256 hash
     */
    generateCacheKey(code) {
        return crypto
            .createHash('sha256')
            .update(code)
            .digest('hex');
    }
}
