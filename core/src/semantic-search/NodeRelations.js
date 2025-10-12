import { NodeMatcher } from './NodeMatcher.js';

/**
 * A utility class for defining and checking relationships between AST nodes.
 */
export class NodeRelations {
  static nodeMatcher = new NodeMatcher();

  /**
   * Checks if nodeA is contained within nodeB
   * @param {Object} nodeA - The potentially contained node
   * @param {Object} nodeB - The containing node
   * @returns {boolean} True if nodeA is inside nodeB
   */
  static inside(nodeA, nodeB) {
      return nodeA.startIndex >= nodeB.startIndex && nodeA.endIndex <= nodeB.endIndex;
  }

  /**
   * Checks if nodeA comes before nodeB in the source code
   * @param {Object} nodeA - First node
   * @param {Object} nodeB - Second node
   * @returns {boolean} True if nodeA precedes nodeB
   */
  static precedes(nodeA, nodeB) {
      return nodeA.endIndex <= nodeB.startIndex;
  }

  /**
   * Checks if nodeA comes after nodeB in the source code
   * @param {Object} nodeA - First node
   * @param {Object} nodeB - Second node
   * @returns {boolean} True if nodeA follows nodeB
   */
  static follows(nodeA, nodeB) {
      return nodeA.startIndex >= nodeB.endIndex;
  }

    /**
     * Checks if nodeA contains nodeB
     * @param {Object} nodeA - The potential parent node
     * @param {Object} nodeB - The potential child node
     * @returns {boolean} True if nodeA contains nodeB
     */
    static contains(nodeA, nodeB) {
        return NodeRelations.inside(nodeB, nodeA);
    }

  /**
   * Checks if nodeA and nodeB do NOT match, considering metavariables and wildcards
   * @param {Object} nodeA - The node to check
   * @param {Object} nodeB - The pattern node to compare against
   * @returns {boolean} True if nodeA and nodeB do not match
   */
  static not(nodeA, nodeB) {
      const matchResult = NodeRelations.nodeMatcher.equalsWithMetavars(nodeA, nodeB);
      return !matchResult.matches;
  }
}