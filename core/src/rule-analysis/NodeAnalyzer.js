/**
 * A utility class for analyzing nodes and extracting related metadata from source code.
 */
export class NodeAnalyzer {
  /**
   * Calculates the line numbers for a node based on its start and end byte indices in the source code.
   * 
   * @param {string} sourceCode - The source code containing the node.
   * @param {number} startIndex - The starting byte index of the node.
   * @param {number} endIndex - The ending byte index of the node.
   * @returns {{startLine: number, endLine: number}} An object with `startLine` and `endLine` properties.
   * @throws {Error} If the inputs are invalid or an error occurs during processing.
   */
  getLineNumbers(sourceCode, startIndex, endIndex) {
    if (typeof sourceCode !== 'string') {
      throw new Error('Invalid input: sourceCode must be a string.');
    }

    if (typeof startIndex !== 'number' || typeof endIndex !== 'number') {
      throw new Error('Invalid input: startIndex and endIndex must be numbers.');
    }

    try {
      const upToStart = sourceCode.slice(0, startIndex);
      const upToEnd = sourceCode.slice(0, endIndex);

      const startLine = (upToStart.match(/\n/g) || []).length + 1;
      const endLine = (upToEnd.match(/\n/g) || []).length + 1;

      return { startLine, endLine };
    } catch (error) {
      throw new Error(`Error in getLineNumbers: ${error.message}`);
    }
  }

  /**
   * Retrieves the text content of a given node.
   * 
   * @param {Object} node - The node object with a `text` property.
   * @returns {string} The text content of the node.
   * @throws {Error} If the input is invalid or an error occurs during processing.
   */
  getAccurateMatchText(node) {
    if (!node || typeof node !== 'object' || typeof node.text !== 'string') {
      throw new Error('Invalid input: node must be an object with a text property of type string.');
    }

    try {
      return node.text;
    } catch (error) {
      throw new Error(`Error in getAccurateMatchText: ${error.message}`);
    }
  }

  /**
   * Checks if metavariables from a new match are consistent with existing metavariables.
   * 
   * @param {Object} existingMetavars - The existing set of metavariables.
   * @param {Object} newMetavars - The new set of metavariables to check.
   * @returns {boolean} `true` if all shared metavariables have matching values, `false` otherwise.
   * @throws {Error} If the inputs are invalid or an error occurs during processing.
   */
  checkMetavariableConsistency(existingMetavars, newMetavars) {
    if (typeof existingMetavars !== 'object' || typeof newMetavars !== 'object') {
      throw new Error('Invalid input: existingMetavars and newMetavars must be objects.');
    }

    try {
      for (const [key, value] of Object.entries(newMetavars)) {
        if (existingMetavars[key] !== undefined && existingMetavars[key] !== value) {
          return false;
        }
      }
      return true;
    } catch (error) {
      throw new Error(`Error in checkMetavariableConsistency: ${error.message}`);
    }
  }
}
