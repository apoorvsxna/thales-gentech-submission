import { NodeMatcher } from './NodeMatcher.js';

/**
 * Defines spatial and logical relationships between AST nodes.
 * Used for context-based pattern matching (inside, follows, precedes, etc.).
 */
export class NodeRelations {
    static nodeMatcher = new NodeMatcher();

    /**
     * Checks if nodeA is contained within nodeB.
     * @param {Object} nodeA - Potentially contained node
     * @param {Object} nodeB - Containing node
     * @returns {boolean} True if nodeA is inside nodeB
     */
    static inside(nodeA, nodeB) {
        return nodeA.startIndex >= nodeB.startIndex && 
               nodeA.endIndex <= nodeB.endIndex;
    }

    /**
     * Checks if nodeA comes before nodeB in source code.
     * @param {Object} nodeA - First node
     * @param {Object} nodeB - Second node
     * @returns {boolean} True if nodeA precedes nodeB
     */
    static precedes(nodeA, nodeB) {
        return nodeA.endIndex <= nodeB.startIndex;
    }

    /**
     * Checks if nodeA comes after nodeB in source code.
     * @param {Object} nodeA - First node
     * @param {Object} nodeB - Second node
     * @returns {boolean} True if nodeA follows nodeB
     */
    static follows(nodeA, nodeB) {
        return nodeA.startIndex >= nodeB.endIndex;
    }

    /**
     * Checks if nodeA contains nodeB.
     * @param {Object} nodeA - Potential parent node
     * @param {Object} nodeB - Potential child node
     * @returns {boolean} True if nodeA contains nodeB
     */
    static contains(nodeA, nodeB) {
        return NodeRelations.inside(nodeB, nodeA);
    }

    /**
     * Checks if nodeA does NOT match nodeB (considering metavariables).
     * @param {Object} nodeA - Node to check
     * @param {Object} nodeB - Pattern node
     * @returns {boolean} True if nodes do not match
     */
    static not(nodeA, nodeB) {
        const matchResult = NodeRelations.nodeMatcher.equalsWithMetavars(nodeA, nodeB);
        return !matchResult.matches;
    }

    /**
     * Checks if nodeA has nodeB as a descendant.
     * Alias for contains() for semantic clarity.
     * @param {Object} nodeA - Parent node
     * @param {Object} nodeB - Descendant node
     * @returns {boolean} True if nodeA has nodeB
     */
    static has(nodeA, nodeB) {
        return NodeRelations.contains(nodeA, nodeB);
    }
}
