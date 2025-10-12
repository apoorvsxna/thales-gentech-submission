import * as acorn from "acorn";
import * as Styx from "styx";

/**
 * A utility class to generate a Control Flow Graph (CFG) from JavaScript source code.
 */
export class CfgBuilder {
  /**
   * Generates a CFG from source code.
   * @param {string} sourceCode The JavaScript source code.
   * @returns {Object | null} The CFG program object from Styx, or null on failure.
   */
  build(sourceCode) {
    console.log("Attempting to build CFG...");
    try {
      const ast = acorn.parse(sourceCode, {
        ecmaVersion: "latest",
        locations: true, // Required for mapping nodes
        allowReturnOutsideFunction: true, // Be lenient with snippets
      });

      const flowProgram = Styx.parse(ast);
      console.log("Successfully built CFG.");
      return flowProgram;
    } catch (error) {
      console.error(`[DEBUG] Failed to build CFG: ${error.message}`);
      return null;
    }
  }

  /**
   * Exports the CFG to a JSON format for inspection.
   * @param {Object} flowProgram The CFG program object from Styx.
   * @returns {string} A JSON string representation of the CFG.
   */
  exportToJson(flowProgram) {
    return Styx.exportAsJson(flowProgram);
  }
}