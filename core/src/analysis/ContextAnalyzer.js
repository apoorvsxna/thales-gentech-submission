import { NodeRelations } from '../matching/NodeRelations.js';

/**
 * Analyzes patterns with context constraints (inside, has, follows, precedes, not).
 * Core engine for rule-based security analysis.
 */
export class ContextAnalyzer {
    /**
     * Creates a new ContextAnalyzer.
     * @param {Object} patternMatcher - PatternMatcher instance
     */
    constructor(patternMatcher) {
        if (!patternMatcher || typeof patternMatcher.find !== 'function') {
            throw new Error('Invalid patternMatcher: must have a find method');
        }
        this.patternMatcher = patternMatcher;
    }

    /**
     * Finds matches for patterns combined with 'any' operator.
     * @param {string} sourceCode - Source code to scan
     * @param {Array} patterns - Array of pattern objects
     * @param {Object} [metavars={}] - Current metavariables
     * @returns {Promise<Array<Object>>} Matches from any pattern
     * @private
     */
    async findAnyMatches(sourceCode, patterns, metavars = {}) {
        const allMatches = [];
        
        for (const pattern of patterns) {
            try {
                const matches = await this.findValidMatches(sourceCode, pattern, null, metavars);
                allMatches.push(...matches);
            } catch (error) {
                console.warn(`Error matching pattern in 'any' block: ${error.message}`);
            }
        }

        return allMatches;
    }

    /**
     * Recursively finds valid matches for a pattern and verifies context constraints.
     * @param {string} sourceCode - Source code to scan
     * @param {Object} patternObj - Pattern with optional context constraints
     * @param {Object|null} [node=null] - Current node to validate
     * @param {Object} [metavars={}] - Current metavariables
     * @returns {Promise<Array<Object>>} Valid matches
     * @throws {Error} If inputs are invalid
     */
    async findValidMatches(sourceCode, patternObj, node = null, metavars = {}) {
        if (typeof sourceCode !== 'string') {
            throw new Error('Invalid input: sourceCode must be a string');
        }

        if (!patternObj || typeof patternObj !== 'object') {
            throw new Error('Invalid input: patternObj must be an object');
        }

        // Handle 'any' operator
        if (patternObj.any) {
            return this.findAnyMatches(sourceCode, patternObj.any, metavars);
        }

        try {
            const currentMatches = await this.patternMatcher.find(sourceCode, patternObj.pattern);

            if (!currentMatches || !Array.isArray(currentMatches.nodes)) {
                throw new Error('Invalid output from patternMatcher: expected nodes array');
            }

            // Filter for metavariable consistency
            const filteredMatches = currentMatches.nodes.filter(match => {
                for (const [key, value] of Object.entries(match.metavariables || {})) {
                    if (metavars[key] !== undefined && metavars[key] !== value) {
                        return false;
                    }
                }
                return true;
            });

            const validMatches = [];

            for (const match of filteredMatches) {
                if (!match.node || typeof match.node !== 'object' || 
                    typeof match.node.startIndex !== 'number' || 
                    typeof match.node.endIndex !== 'number') {
                    continue;
                }

                let isValidMatch = true;
                const combinedMetavars = { ...metavars, ...(match.metavariables || {}) };

                // Validate each context constraint
                for (const [contextType, contextPattern] of Object.entries(patternObj)) {
                    if (contextType === "pattern" || contextType === "any") continue;

                    if (!NodeRelations[contextType] || typeof NodeRelations[contextType] !== 'function') {
                        throw new Error(`Invalid contextType: NodeRelations.${contextType} is not defined`);
                    }

                    const contextMatches = await this.findValidMatches(
                        sourceCode,
                        contextType === "not" ? contextPattern : contextPattern,
                        null,
                        combinedMetavars
                    );

                    // For "not": ALL context matches must satisfy the relation
                    // For others: ANY context match must satisfy the relation
                    const relationCheck = contextType === "not" ? 
                        (matches) => matches.every(contextMatch => 
                            NodeRelations.not(match.node, contextMatch.node)
                        ) :
                        (matches) => matches.some(contextMatch => 
                            NodeRelations[contextType](match.node, contextMatch.node)
                        );

                    if (!relationCheck(contextMatches)) {
                        isValidMatch = false;
                        break;
                    }
                }

                if (isValidMatch) {
                    validMatches.push(match);
                }
            }

            return validMatches;
        } catch (error) {
            throw new Error(`Error in findValidMatches: ${error.message}`);
        }
    }
}
