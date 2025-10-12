/**
 * Maps tree-sitter AST nodes to their corresponding nodes/edges in a Styx CFG
 * using character location indices.
 */
export class AstNodeMapper {
  constructor(flowProgram) {
    this.flowProgram = flowProgram;
    this.allCfgEdges = this.flattenEdges(flowProgram);
    console.log(`[DEBUG] AstNodeMapper initialized with ${this.allCfgEdges.length} total CFG edges.`);
  }

  /**
   * Flattens all edges from the CFG into a single list for easier searching.
   * @private
   */
  flattenEdges(flowProgram) {
    let edges = [];
    if (flowProgram?.flowGraph?.edges) {
      edges.push(...flowProgram.flowGraph.edges);
    }
    if (Array.isArray(flowProgram?.functions)) {
      for (const func of flowProgram.functions) {
        if (func?.flowGraph?.edges) {
          edges.push(...func.flowGraph.edges);
        }
      }
    }
    return edges;
  }

  /**
   * Finds the CFG edge whose AST node best matches the tree-sitter node's location.
   * @param {Object} treeSitterNode A node from tree-sitter.
   * @returns {Object | null} The matching Styx CFG edge, or null if not found.
   */
  findCfgEdgeForNode(treeSitterNode) {
    const { startIndex, endIndex, text } = treeSitterNode;
    const foundEdge = this.allCfgEdges.find(edge => {
      if (!edge.data || edge.data.start === undefined || edge.data.end === undefined) {
        return false;
      }
      return edge.data.start <= startIndex && edge.data.end >= endIndex;
    });

    if (foundEdge) {
      // styx specific fix here: i need to access the IDs via the source and target node objects.
      console.log(`[DEBUG] Mapped tree-sitter node "${text}" [${startIndex}-${endIndex}] to CFG edge ${foundEdge.source.id}->${foundEdge.target.id} [${foundEdge.data.start}-${foundEdge.data.end}] with label "${foundEdge.label}"`);
    } else {
      console.warn(`[DEBUG] Could not map tree-sitter node "${text}" [${startIndex}-${endIndex}] to any CFG edge.`);
    }

    return foundEdge || null;
  }
}