/**
 * Extracts metadata and provides utilities for analyzing AST nodes.
 * Handles line number calculation, text extraction, and metavariable consistency.
 */
export class NodeMetadata {
    /**
     * Calculates line numbers for a node based on byte indices.
     * @param {string} sourceCode - Source code containing the node
     * @param {number} startIndex - Starting byte index
     * @param {number} endIndex - Ending byte index
     * @returns {Object} {startLine: number, endLine: number}
     * @throws {Error} If inputs are invalid
     */
    getLineNumbers(sourceCode, startIndex, endIndex) {
        if (typeof sourceCode !== 'string') {
            throw new Error('Invalid input: sourceCode must be a string');
        }

        if (typeof startIndex !== 'number' || typeof endIndex !== 'number') {
            throw new Error('Invalid input: startIndex and endIndex must be numbers');
        }

        try {
            const upToStart = sourceCode.slice(0, startIndex);
            const upToEnd = sourceCode.slice(0, endIndex);

            const startLine = (upToStart.match(/\n/g) || []).length + 1;
            const endLine = (upToEnd.match(/\n/g) || []).length + 1;

            return { startLine, endLine };
        } catch (error) {
            throw new Error(`Error calculating line numbers: ${error.message}`);
        }
    }

    /**
     * Retrieves text content of a node.
     * @param {Object} node - AST node with text property
     * @returns {string} Text content
     * @throws {Error} If node is invalid
     */
    getNodeText(node) {
        if (!node || typeof node !== 'object' || typeof node.text !== 'string') {
            throw new Error('Invalid input: node must have a text property');
        }

        try {
            return node.text;
        } catch (error) {
            throw new Error(`Error extracting node text: ${error.message}`);
        }
    }

    /**
     * Checks if new metavariables are consistent with existing ones.
     * @param {Object} existingMetavars - Existing metavariables
     * @param {Object} newMetavars - New metavariables to check
     * @returns {boolean} True if consistent
     * @throws {Error} If inputs are invalid
     */
    checkMetavariableConsistency(existingMetavars, newMetavars) {
        if (typeof existingMetavars !== 'object' || typeof newMetavars !== 'object') {
            throw new Error('Invalid input: metavariables must be objects');
        }

        try {
            for (const [key, value] of Object.entries(newMetavars)) {
                if (existingMetavars[key] !== undefined && existingMetavars[key] !== value) {
                    return false;
                }
            }
            return true;
        } catch (error) {
            throw new Error(`Error checking metavariable consistency: ${error.message}`);
        }
    }

    /**
     * Merges two metavariable objects, checking for conflicts.
     * @param {Object} metavars1 - First metavariable set
     * @param {Object} metavars2 - Second metavariable set
     * @returns {Object|null} Merged metavariables or null if conflict
     */
    mergeMetavariables(metavars1, metavars2) {
        if (!this.checkMetavariableConsistency(metavars1, metavars2)) {
            return null;
        }
        return { ...metavars1, ...metavars2 };
    }

    /**
     * Extracts location information from a node.
     * @param {Object} node - AST node
     * @returns {Object} {startIndex, endIndex, startLine, endLine, text}
     */
    getNodeLocation(node) {
        if (!node) {
            throw new Error('Invalid node: node is null or undefined');
        }

        return {
            startIndex: node.startIndex,
            endIndex: node.endIndex,
            text: node.text
        };
    }

    /**
     * Creates a match result object with standardized format.
     * @param {Object} node - Matched AST node
     * @param {Object} metavariables - Captured metavariables
     * @param {Object} [additional={}] - Additional properties
     * @returns {Object} Standardized match result
     */
    createMatchResult(node, metavariables, additional = {}) {
        return {
            node,
            metavariables,
            ...additional
        };
    }
}
