/**
 * Represents a graph structure for tracking data flow through a program.
 * Maintains nodes, edges and provides graph operations for data flow analysis.
 * Uses optimized edge caching for faster path finding operations.
 */
export class DataFlowGraph {
    constructor() {
        this.nodes = new Map(); // id -> node
        this.edges = new Map(); // id -> edge
        this.nodesByName = new Map(); // name -> Set of node ids
        this.outgoingEdgesByNode = new Map(); // nodeId -> Edge[]
        this.nextNodeId = 1;
        this.nextEdgeId = 1;
    }

    /**
     * Adds a node to the graph
     * @param {DataFlowNode} node - Node to add
     * @returns {string} Generated node ID
     */
    addNode(node) {
        const id = `n${this.nextNodeId++}`;
        node.id = id;
        this.nodes.set(id, node);

        if (node.name) {
            if (!this.nodesByName.has(node.name)) {
                this.nodesByName.set(node.name, new Set());
            }
            this.nodesByName.get(node.name).add(id);
        }
        return id;
    }

    /**
     * Adds an edge between two nodes with optimized edge caching
     * @param {DataFlowNode} fromNode - Source node
     * @param {DataFlowNode} toNode - Target node
     * @param {string} type - Type of edge (e.g., 'assignment', 'flow')
     * @returns {string} Generated edge ID
     */
    addEdge(fromNode, toNode, type) {
        const id = `e${this.nextEdgeId++}`;
        const edge = new DataFlowEdge(id, fromNode.id, toNode.id, type);
        
        // Add to main edges Map
        this.edges.set(id, edge);
        
        // Update outgoing edges cache
        if (!this.outgoingEdgesByNode.has(fromNode.id)) {
            this.outgoingEdgesByNode.set(fromNode.id, []);
        }
        this.outgoingEdgesByNode.get(fromNode.id).push(edge);
        
        return id;
    }

    /**
     * Retrieves a node by its ID
     * @param {string} id - Node ID
     * @returns {DataFlowNode|undefined} Found node or undefined
     */
    getNode(id) {
        return this.nodes.get(id);
    }

    /**
     * Gets all nodes with a specific name
     * @param {string} name - Node name to search for
     * @returns {Array<DataFlowNode>} Array of matching nodes
     */
    getNodesWithName(name) {
        const nodeIds = this.nodesByName.get(name);
        if (!nodeIds) return [];
        return Array.from(nodeIds).map(id => this.nodes.get(id));
    }

    /**
     * Gets all edges leaving a node using cached edge lookup
     * @param {string} nodeId - Source node ID
     * @returns {Array<DataFlowEdge>} Array of outgoing edges
     */
    getOutgoingEdges(nodeId) {
        return this.outgoingEdgesByNode.get(nodeId) || [];
    }

    /**
     * Gets all edges entering a node
     * @param {string} nodeId - Target node ID
     * @returns {Array<DataFlowEdge>} Array of incoming edges
     */
    getIncomingEdges(nodeId) {
        return Array.from(this.edges.values()).filter(
            edge => edge.toId === nodeId
        );
    }

    /**
     * Finds all possible paths between two nodes using iterative DFS
     * @param {string} startNodeId - Starting node ID
     * @param {string} endNodeId - Target node ID
     * @param {number} [maxPathLength=50] - Maximum path length to consider
     * @returns {Array<Array<string>>} All paths found (arrays of node IDs)
     */
    findAllPaths(startNodeId, endNodeId, maxPathLength = 50) {
        const stack = [{
            node: startNodeId,
            path: [startNodeId],
            visited: new Set([startNodeId])
        }];
        const paths = [];

        while (stack.length > 0) {
            const {node, path, visited} = stack.pop();
            
            if (node === endNodeId && path.length > 1) {
                paths.push(path);
                continue;
            }

            if (path.length >= maxPathLength) continue;

            // Use cached outgoing edges for faster lookup
            const outgoingEdges = this.getOutgoingEdges(node);
            for (const edge of outgoingEdges) {
                if (!visited.has(edge.toId)) {
                    const newVisited = new Set(visited);
                    newVisited.add(edge.toId);
                    stack.push({
                        node: edge.toId,
                        path: [...path, edge.toId],
                        visited: newVisited
                    });
                }
            }
        }

        return paths;
    }

    /**
     * Finds all source nodes that can reach this node
     * @param {string} nodeId - Node to find sources for
     * @returns {Array<DataFlowNode>} Array of source nodes
     */
    findSourcesForNode(nodeId) {
        const visited = new Set();
        const sources = new Set();
        const queue = [nodeId];

        while (queue.length > 0) {
            const currentId = queue.shift();
            if (visited.has(currentId)) continue;

            visited.add(currentId);
            const incomingEdges = this.getIncomingEdges(currentId);

            if (incomingEdges.length === 0) {
                sources.add(currentId);
            }

            for (const edge of incomingEdges) {
                queue.push(edge.fromId);
            }
        }

        return Array.from(sources).map(id => this.nodes.get(id));
    }

    /**
     * Finds all nodes reachable from a starting node
     * @param {string} startNodeId - Starting node ID
     * @returns {Array<DataFlowNode>} Array of reachable nodes
     */
    findNodesReachableFrom(startNodeId) {
        const visited = new Set();
        const reachable = new Set();
        const queue = [startNodeId];

        while (queue.length > 0) {
            const currentId = queue.shift();
            if (visited.has(currentId)) continue;

            visited.add(currentId);
            reachable.add(currentId);

            // Use cached outgoing edges for faster lookup
            const outgoingEdges = this.getOutgoingEdges(currentId);
            for (const edge of outgoingEdges) {
                queue.push(edge.toId);
            }
        }

        return Array.from(reachable).map(id => this.nodes.get(id));
    }

    /**
     * Removes an edge from the graph and updates caches
     * @param {string} edgeId - ID of edge to remove
     * @returns {boolean} True if edge was found and removed
     */
    removeEdge(edgeId) {
        const edge = this.edges.get(edgeId);
        if (!edge) return false;

        // Remove from main edges Map
        this.edges.delete(edgeId);

        // Remove from outgoing edges cache
        const outgoingEdges = this.outgoingEdgesByNode.get(edge.fromId);
        if (outgoingEdges) {
            const index = outgoingEdges.findIndex(e => e.id === edgeId);
            if (index !== -1) {
                outgoingEdges.splice(index, 1);
                // Clean up empty arrays
                if (outgoingEdges.length === 0) {
                    this.outgoingEdgesByNode.delete(edge.fromId);
                }
            }
        }

        return true;
    }

    /**
     * Clears all data from the graph
     */
    clear() {
        this.nodes.clear();
        this.edges.clear();
        this.nodesByName.clear();
        this.outgoingEdgesByNode.clear();
        this.nextNodeId = 1;
        this.nextEdgeId = 1;
    }
}

/**
 * Base class for all nodes in the data flow graph
 */
export class DataFlowNode {
    /**
     * @param {string} type - Node type identifier
     * @param {string|null} name - Node name (if applicable)
     * @param {Object|null} node - Original AST node
     */
    constructor(type, name = null, node = null) {
        this.id = null; // Set when added to graph
        this.type = type;
        this.name = name;
        this.astNode = node; // Original AST node
        this.metadata = new Map();
    }

    setMetadata(key, value) {
        this.metadata.set(key, value);
    }

    getMetadata(key) {
        return this.metadata.get(key);
    }
}

/**
 * Represents a variable in the data flow graph
 */
export class VariableNode extends DataFlowNode {
    constructor(name, node = null, scope = null) {
        super("variable", name, node);
        this.scope = scope;
    }
}

/**
 * Represents a literal value in the data flow graph
 */
export class LiteralNode extends DataFlowNode {
    constructor(value, node = null) {
        super("literal", null, node);
        this.value = value;
    }
}

/**
 * Represents an operation in the data flow graph
 */
export class OperationNode extends DataFlowNode {
    constructor(operator, node = null) {
        super("operation", null, node);
        this.operator = operator;
    }
}

/**
 * Represents an edge in the data flow graph
 */
export class DataFlowEdge {
    constructor(id, fromId, toId, type) {
        this.id = id;
        this.fromId = fromId;
        this.toId = toId;
        this.type = type;
        this.metadata = new Map();
    }

    setMetadata(key, value) {
        this.metadata.set(key, value);
    }

    getMetadata(key) {
        return this.metadata.get(key);
    }
}

/**
 * Utility class to build data flow graphs
 */
export class GraphBuilder {
    constructor() {
        this.graph = new DataFlowGraph();
    }

    createVariableNode(name, astNode = null, scope = null) {
        const node = new VariableNode(name, astNode, scope);
        return this.graph.addNode(node);
    }

    createLiteralNode(value, astNode = null) {
        const node = new LiteralNode(value, astNode);
        return this.graph.addNode(node);
    }

    createOperationNode(operator, astNode = null) {
        const node = new OperationNode(operator, astNode);
        return this.graph.addNode(node);
    }

    addDataFlowEdge(fromNode, toNode, type = "flow") {
        return this.graph.addEdge(fromNode, toNode, type);
    }

    buildFromAssignment(lhs, rhs, astNode) {
        const lhsId = this.createVariableNode(lhs.text, lhs);
        let rhsId;

        if (rhs.type === "identifier") {
            rhsId = this.createVariableNode(rhs.text, rhs);
        } else if (rhs.type === "string" || rhs.type === "number") {
            rhsId = this.createLiteralNode(rhs.text, rhs);
        } else {
            rhsId = this.createOperationNode(rhs.type, rhs);
        }

        this.addDataFlowEdge(
            this.graph.getNode(rhsId),
            this.graph.getNode(lhsId),
            "assignment"
        );

        return this.graph;
    }

    getGraph() {
        return this.graph;
    }
}