import { NodeRelations } from '../semantic-search/NodeRelations.js';

/**
 * Handles context-based pattern matching in source code, including constraints like `inside`, `has`, `follows`, and `precedes`.
 */
export class ContextMatcher {
  /**
   * Initializes the `ContextMatcher` class.
   * 
   * @param {Object} patternFinder - An object with a `find` method for pattern matching.
   * @throws {Error} If `patternFinder` is invalid or does not have a `find` method.
   */
  constructor(patternFinder) {
    if (!patternFinder || typeof patternFinder.find !== 'function') {
      throw new Error('Invalid input: patternFinder must be an object with a find method.');
    }
    this.patternFinder = patternFinder;
  }

  /**
   * Finds matches for patterns combined with the 'any' operator.
   * 
   * @param {string} sourceCode - The source code to scan.
   * @param {Array} patterns - Array of pattern objects to match against.
   * @param {Object} metavars - Current metavariables to maintain consistency.
   * @returns {Promise<Array<Object>>} Array of matches from any of the patterns.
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
        // Continue with other patterns even if one fails
      }
    }

    return allMatches;
  }

  /**
   * Recursively finds valid matches for a pattern and verifies all its context constraints.
   * 
   * @param {string} sourceCode - The source code to scan.
   * @param {Object} patternObj - The pattern object containing the `pattern` and its context constraints.
   * @param {Object|null} node - The current node to validate against (if any).
   * @param {Object} metavars - Current metavariables to maintain consistency.
   * @returns {Promise<Array<Object>>} A promise that resolves to an array of valid matches.
   * @throws {Error} If any input is invalid or an error occurs during pattern matching.
   */
  async findValidMatches(sourceCode, patternObj, node = null, metavars = {}) {
    if (typeof sourceCode !== 'string') {
      throw new Error('Invalid input: sourceCode must be a string.');
    }

    if (!patternObj || typeof patternObj !== 'object') {
      throw new Error('Invalid input: patternObj must be a valid object.');
    }

    // Handle 'any' operator
    if (patternObj.any) {
      return this.findAnyMatches(sourceCode, patternObj.any, metavars);
    }

    try {
      const currentMatches = await this.patternFinder.find(sourceCode, patternObj.pattern);

      if (!currentMatches || !Array.isArray(currentMatches.nodes)) {
        throw new Error('Invalid output from patternFinder: expected nodes to be an array.');
      }

      // Filter matches for metavariable consistency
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
            throw new Error(`Invalid contextType: NodeRelations does not define a function for ${contextType}.`);
          }

          const contextMatches = await this.findValidMatches(
            sourceCode,
            contextType === "not" ? contextPattern : contextPattern,
            null,
            combinedMetavars
          );

          // For "not" operator, we want ALL matches to satisfy the relation
          // For other operators, we want ANY match to satisfy the relation
          const relationCheck = contextType === "not" ? 
            (matches) => matches.every(contextMatch => NodeRelations.not(match.node, contextMatch.node)) :
            (matches) => matches.some(contextMatch => NodeRelations[contextType](match.node, contextMatch.node));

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