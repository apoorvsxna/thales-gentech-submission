/**
 * Maps tree-sitter AST nodes to CFG nodes/edges.
 * Uses character location indices for precise mapping.
 */
export class NodeMapper {
    /**
     * Creates a new NodeMapper.
     * @param {Object} flowProgram - Styx CFG program
     */
    constructor(flowProgram) {
        this.flowProgram = flowProgram;
        this.allCfgEdges = this.flattenEdges(flowProgram);
        console.log(`[NodeMapper] Initialized with ${this.allCfgEdges.length} CFG edges`);
    }

    /**
     * Flattens all CFG edges into a single list.
     * @private
     * @param {Object} flowProgram - CFG program
     * @returns {Array} All edges
     */
    flattenEdges(flowProgram) {
        const edges = [];
        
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
     * Finds CFG edge that best matches a tree-sitter node's location.
     * @param {Object} treeSitterNode - Tree-sitter node
     * @returns {Object|null} Matching CFG edge or null
     */
    findCfgEdgeForNode(treeSitterNode) {
        const { startIndex, endIndex, text } = treeSitterNode;
        
        const foundEdge = this.allCfgEdges.find(edge => {
            if (!edge.data || edge.data.start === undefined || edge.data.end === undefined) {
                return false;
            }
            // CFG edge must encompass the tree-sitter node
            return edge.data.start <= startIndex && edge.data.end >= endIndex;
        });

        if (foundEdge) {
            console.log(
                `[NodeMapper] Mapped "${text}" [${startIndex}-${endIndex}] to ` +
                `CFG edge ${foundEdge.source.id}->${foundEdge.target.id} ` +
                `[${foundEdge.data.start}-${foundEdge.data.end}] "${foundEdge.label}"`
            );
        } else {
            console.warn(
                `[NodeMapper] Could not map "${text}" [${startIndex}-${endIndex}] to any CFG edge`
            );
        }

        return foundEdge || null;
    }

    /**
     * Finds all CFG edges within a range.
     * @param {number} startIndex - Start byte index
     * @param {number} endIndex - End byte index
     * @returns {Array} Matching CFG edges
     */
    findEdgesInRange(startIndex, endIndex) {
        return this.allCfgEdges.filter(edge => {
            if (!edge.data) return false;
            return edge.data.start >= startIndex && edge.data.end <= endIndex;
        });
    }

    /**
     * Gets statistics about the mapper.
     * @returns {Object} Stats
     */
    getStats() {
        return {
            totalEdges: this.allCfgEdges.length,
            hasFlowGraph: !!this.flowProgram?.flowGraph,
            functionCount: this.flowProgram?.functions?.length || 0
        };
    }
}
