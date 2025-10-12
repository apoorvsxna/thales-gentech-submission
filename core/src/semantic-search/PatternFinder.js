import { TreeUtility } from './TreeUtility.js';
import { NodeMatcher } from './NodeMatcher.js';

/**
 * Class responsible for finding patterns in a source code AST.
 * Uses type-based indexing for efficient pattern matching.
 */
export class PatternFinder {
  constructor() {
    this.treeUtility = new TreeUtility();
    this.matcher = new NodeMatcher();
  }

  /**
   * Finds all AST nodes in the source code that match a given pattern.
   * 
   * @param {string} sourceCode - The source code to search through.
   * @param {string} pattern - The pattern to match against.
   * @returns {Promise<{nodes: Array<{node: Object, metavariables: Object}>}>} 
   *          An object containing matching nodes and their metavariables.
   * @throws {Error} If inputs are invalid, or if parsing or matching fails.
   */  
  async find(sourceCode, pattern) {
    if (typeof sourceCode !== 'string' || typeof pattern !== 'string') {
      throw new Error('Invalid input: sourceCode and pattern must be strings.');
    }

    try {
      // Parse the formatted source code and pattern
      const sourceTree = this.treeUtility.parse(sourceCode);
      const parsedPattern = this.treeUtility.parse(pattern);
      
      // Get the deepest single child of the pattern
      const targetNode = this.treeUtility.getDeepestSingleChild(parsedPattern.rootNode);
      
      // Get only nodes of matching type from source
      const candidateNodes = this.treeUtility.getNodesOfType(sourceCode, targetNode.type);
      
      const matches = [];

      // Match only against nodes of the same type
      for (let sourceNode of candidateNodes) {
        if (!sourceNode || typeof sourceNode !== 'object') {
          throw new Error('Invalid source node encountered during matching.');
        }

        const matchResult = this.matcher.equalsWithMetavars(sourceNode, targetNode);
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
      throw new Error(`Pattern finding error: ${error.message}`);
    }
  }
}