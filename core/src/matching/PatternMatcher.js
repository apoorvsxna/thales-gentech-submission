import { TreeParser } from './TreeParser.js';
import { NodeMatcher } from './NodeMatcher.js';

/**
 * High-level pattern matching interface.
 * Finds all nodes in source code that match a given pattern.
 */
export class PatternMatcher {
    constructor() {
        this.treeParser = new TreeParser();
        this.nodeMatcher = new NodeMatcher();
    }

    /**
     * Finds all AST nodes matching a pattern.
     * @param {string} sourceCode - Source code to search
     * @param {string} pattern - Pattern to match
     * @returns {Promise<Object>} {nodes: Array<{node, metavariables}>}
     * @throws {Error} If inputs are invalid or matching fails
     */
    async find(sourceCode, pattern) {
        if (typeof sourceCode !== 'string' || typeof pattern !== 'string') {
            throw new Error('Invalid input: sourceCode and pattern must be strings');
        }

        try {
            // Parse both source and pattern
            const sourceTree = this.treeParser.parse(sourceCode);
            const patternTree = this.treeParser.parse(pattern);
            
            // Get the actual pattern node (skip wrapper nodes)
            const patternNode = this.treeParser.getDeepestSingleChild(patternTree.rootNode);
            
            // Get candidate nodes of matching type for efficiency
            const candidateNodes = this.treeParser.getNodesOfType(sourceCode, patternNode.type);
            
            const matches = [];

            // Match pattern against candidates only
            for (const sourceNode of candidateNodes) {
                if (!sourceNode || typeof sourceNode !== 'object') {
                    throw new Error('Invalid source node encountered during matching');
                }

                const matchResult = this.nodeMatcher.equalsWithMetavars(sourceNode, patternNode);
                
                if (matchResult.matches) {
                    matches.push({
                        node: sourceNode,
                        metavariables: matchResult.metavariables,
                    });
                    sourceNode.metavariables = matchResult.metavariables;
                }
            }

            return { nodes: matches };
        } catch (error) {
            throw new Error(`Pattern matching error: ${error.message}`);
        }
    }

    /**
     * Clears internal caches.
     */
    clearCache() {
        this.treeParser.clearCache();
    }

    /**
     * Gets cache statistics.
     * @returns {Object} Cache stats
     */
    getCacheStats() {
        return this.treeParser.getCacheStats();
    }
}
