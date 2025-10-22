import * as acorn from "acorn";
import * as Styx from "styx";

/**
 * Builds Control Flow Graphs (CFG) from JavaScript source code.
 * Uses Acorn for parsing and Styx for CFG generation.
 */
export class ControlFlowGraph {
    /**
     * Builds a CFG from source code.
     * @param {string} sourceCode - JavaScript source code
     * @returns {Object|null} CFG program object or null on failure
     */
    build(sourceCode) {
        console.log("[CFG] Building control flow graph...");
        
        try {
            const ast = acorn.parse(sourceCode, {
                ecmaVersion: "latest",
                locations: true,
                allowReturnOutsideFunction: true
            });

            const flowProgram = Styx.parse(ast);
            console.log("[CFG] Successfully built control flow graph");
            return flowProgram;
        } catch (error) {
            console.error(`[CFG] Failed to build: ${error.message}`);
            return null;
        }
    }

    /**
     * Exports CFG to JSON format for inspection.
     * @param {Object} flowProgram - CFG program object
     * @returns {string} JSON representation
     */
    exportToJson(flowProgram) {
        if (!flowProgram) {
            throw new Error('Cannot export null or undefined flowProgram');
        }
        return Styx.exportAsJson(flowProgram);
    }

    /**
     * Gets all nodes from the CFG.
     * @param {Object} flowProgram - CFG program object
     * @returns {Array} All CFG nodes
     */
    getAllNodes(flowProgram) {
        const nodes = [];
        
        if (flowProgram?.flowGraph?.nodes) {
            nodes.push(...flowProgram.flowGraph.nodes);
        }
        
        if (Array.isArray(flowProgram?.functions)) {
            flowProgram.functions.forEach(func => {
                if (func.flowGraph?.nodes) {
                    nodes.push(...func.flowGraph.nodes);
                }
            });
        }
        
        return nodes;
    }

    /**
     * Gets all edges from the CFG.
     * @param {Object} flowProgram - CFG program object
     * @returns {Array} All CFG edges
     */
    getAllEdges(flowProgram) {
        const edges = [];
        
        if (flowProgram?.flowGraph?.edges) {
            edges.push(...flowProgram.flowGraph.edges);
        }
        
        if (Array.isArray(flowProgram?.functions)) {
            flowProgram.functions.forEach(func => {
                if (func.flowGraph?.edges) {
                    edges.push(...func.flowGraph.edges);
                }
            });
        }
        
        return edges;
    }

    /**
     * Validates that a CFG is properly formed.
     * @param {Object} flowProgram - CFG to validate
     * @returns {boolean} True if valid
     */
    isValid(flowProgram) {
        if (!flowProgram) return false;
        if (!flowProgram.flowGraph) return false;
        if (!Array.isArray(flowProgram.flowGraph.nodes)) return false;
        if (!Array.isArray(flowProgram.flowGraph.edges)) return false;
        return true;
    }
}
