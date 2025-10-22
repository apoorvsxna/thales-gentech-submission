/**
 * Traces taint propagation through a Control Flow Graph.
 * Implements worklist algorithm for data flow analysis.
 */
export class TaintTracer {
    /**
     * Creates a new TaintTracer.
     * @param {Object} contextAnalyzer - ContextAnalyzer instance for pattern matching
     * @param {Object} cfg - ControlFlowGraph instance
     */
    constructor(contextAnalyzer, cfg) {
        this.contextAnalyzer = contextAnalyzer;
        this.cfg = cfg;
        this.allEdges = [];
        this.allNodes = [];
    }

    /**
     * Traces taint from a source through the CFG.
     * @param {Object} flowProgram - CFG program
     * @param {Object} sourceEdge - Starting CFG edge (taint source)
     * @param {Object} rule - Dataflow rule with sanitizers/propagators
     * @param {Array} sanitizerMatches - Matched sanitizer locations
     * @param {string} sourceCode - Original source code
     * @param {Object} nodeMapper - NodeMapper instance
     * @returns {Promise<Map>} Taint states for each CFG node
     */
    async trace(flowProgram, sourceEdge, rule, sanitizerMatches, sourceCode, nodeMapper) {
        this.allNodes = this.cfg.getAllNodes(flowProgram);
        this.allEdges = this.cfg.getAllEdges(flowProgram);

        // Build sanitizer lookup map
        const sanitizerEdgeMap = this.buildSanitizerMap(sanitizerMatches, rule, nodeMapper);

        // Initialize taint states
        const taintStates = new Map();
        this.allNodes.forEach(node => taintStates.set(node.id, new Set()));

        // Get initial tainted variable
        const initialTaint = this.getAssignedVariable(sourceEdge.data);
        if (!initialTaint) {
            console.warn(`[TaintTracer] Source edge "${sourceEdge.label}" does not assign to a variable`);
            return taintStates;
        }

        console.log(`[TaintTracer] Initial taint: '${initialTaint}' at edge ${sourceEdge.source.id}->${sourceEdge.target.id}`);

        // Initialize worklist with destination node
        const worklist = [];
        const destinationNodeId = sourceEdge.target.id;
        const initialTaintSet = taintStates.get(destinationNodeId);
        
        if (!initialTaintSet) {
            console.error(`[TaintTracer] FATAL: Could not find taint set for node ${destinationNodeId}`);
            return taintStates;
        }

        initialTaintSet.add(initialTaint);
        worklist.push(destinationNodeId);
        console.log(`[TaintTracer] Starting worklist with node [${destinationNodeId}]`);

        // Worklist algorithm
        while (worklist.length > 0) {
            const currentNodeId = worklist.shift();
            const currentTaintSet = taintStates.get(currentNodeId);
            
            console.log(`[TaintTracer] Processing node [${currentNodeId}]. Taint: { ${[...currentTaintSet].join(', ')} }`);

            const outgoingEdges = this.allEdges.filter(e => e.source.id === currentNodeId);
            
            for (const edge of outgoingEdges) {
                const newTaints = await this.propagate(
                    currentTaintSet,
                    edge,
                    rule,
                    sanitizerEdgeMap,
                    sourceCode
                );
                
                const destinationTaintSet = taintStates.get(edge.target.id);
                const originalSize = destinationTaintSet.size;
                
                newTaints.forEach(taint => destinationTaintSet.add(taint));

                if (destinationTaintSet.size > originalSize) {
                    if (!worklist.includes(edge.target.id)) {
                        worklist.push(edge.target.id);
                    }
                    console.log(
                        `[TaintTracer] Taint changed at node [${edge.target.id}]. ` +
                        `New set: { ${[...destinationTaintSet].join(', ')} }`
                    );
                }
            }
        }

        console.log("[TaintTracer] Taint tracing complete");
        return taintStates;
    }

    /**
     * Propagates taint across a single CFG edge.
     * @private
     * @param {Set} incomingTaintSet - Tainted variables before edge
     * @param {Object} edge - CFG edge
     * @param {Object} rule - Dataflow rule
     * @param {Map} sanitizerEdgeMap - Sanitizer lookup
     * @param {string} sourceCode - Source code
     * @returns {Promise<Set>} Tainted variables after edge
     */
    async propagate(incomingTaintSet, edge, rule, sanitizerEdgeMap, sourceCode) {
        const astNode = edge.data;
        const resultingTaintSet = new Set(incomingTaintSet);
        
        if (!astNode) return resultingTaintSet;

        // 1. Check for explicit metavariable-based sanitizers
        if (sanitizerEdgeMap.has(edge)) {
            const sanitizerInfo = sanitizerEdgeMap.get(edge);
            const varToSanitizeName = sanitizerInfo.varToSanitize;
            const sanitizedVar = sanitizerInfo.metavariables[varToSanitizeName];
            
            if (sanitizedVar) {
                console.log(
                    `[TaintTracer] Edge ${edge.source.id}->${edge.target.id} "${edge.label}": ` +
                    `Taint KILLED for '${sanitizedVar}' by SANITIZER`
                );
                resultingTaintSet.delete(sanitizedVar);
                return resultingTaintSet;
            }
        }

        // 2. Check for propagators
        const propagators = Array.isArray(rule.propagator) ? rule.propagator : (rule.propagator ? [rule.propagator] : []);
        
        for (const prop of propagators) {
            const matches = await this.contextAnalyzer.findValidMatches(
                sourceCode,
                { pattern: prop.pattern }
            );
            
            for (const match of matches) {
                if (match.node.startIndex >= astNode.start && match.node.endIndex <= astNode.end) {
                    const usedVars = this.getUsedVariables(astNode);
                    const isTainted = [...usedVars].some(v => incomingTaintSet.has(v));
                    const varToPropagate = match.metavariables[prop.propagateTo];
                    
                    if (isTainted && varToPropagate) {
                        resultingTaintSet.add(varToPropagate);
                        console.log(
                            `[TaintTracer] Edge ${edge.source.id}->${edge.target.id} "${edge.label}": ` +
                            `Taint PROPAGATED to '${varToPropagate}' by PROPAGATOR`
                        );
                    }
                }
            }
        }

        // 3. Handle standard assignments
        const assignedTo = this.getAssignedVariable(astNode);
        if (assignedTo) {
            const usedVars = this.getUsedVariables(astNode.right || astNode.init);
            const isTainted = [...usedVars].some(v => resultingTaintSet.has(v));
            
            if (isTainted) {
                resultingTaintSet.add(assignedTo);
                console.log(
                    `[TaintTracer] Edge ${edge.source.id}->${edge.target.id} "${edge.label}": ` +
                    `Taint PROPAGATED to '${assignedTo}'`
                );
            } else {
                resultingTaintSet.delete(assignedTo);
                console.log(
                    `[TaintTracer] Edge ${edge.source.id}->${edge.target.id} "${edge.label}": ` +
                    `Taint KILLED for '${assignedTo}'`
                );
            }
        }

        return resultingTaintSet;
    }

    /**
     * Builds sanitizer edge lookup map.
     * @private
     */
    buildSanitizerMap(sanitizerMatches, rule, nodeMapper) {
        const sanitizerEdgeMap = new Map();
        const sanitizerRule = Array.isArray(rule.sanitizer) ? rule.sanitizer[0] : rule.sanitizer;
        
        if (sanitizerRule && sanitizerRule.sanitize) {
            for (const match of sanitizerMatches) {
                const edge = nodeMapper.findCfgEdgeForNode(match.node);
                if (edge) {
                    sanitizerEdgeMap.set(edge, {
                        metavariables: match.metavariables,
                        varToSanitize: sanitizerRule.sanitize
                    });
                }
            }
        }
        
        return sanitizerEdgeMap;
    }

    /**
     * Extracts assigned variable from AST node.
     * @param {Object} astNode - AST node
     * @returns {string|null} Variable name or null
     */
    getAssignedVariable(astNode) {
        if (!astNode) return null;
        if (astNode.type === 'AssignmentExpression') return astNode.left?.name;
        if (astNode.type === 'VariableDeclarator') return astNode.id?.name;
        return null;
    }

    /**
     * Extracts all variables used in an AST node.
     * @param {Object} astNode - AST node
     * @returns {Set<string>} Set of variable names
     */
    getUsedVariables(astNode) {
        const vars = new Set();
        if (!astNode) return vars;
        
        const stack = [astNode];
        while (stack.length > 0) {
            const node = stack.pop();
            if (!node) continue;
            
            if (node.type === 'Identifier') {
                vars.add(node.name);
            }
            
            for (const key in node) {
                if (key !== 'loc') {
                    const child = node[key];
                    if (typeof child === 'object' && child !== null) {
                        if (Array.isArray(child)) {
                            child.forEach(item => stack.push(item));
                        } else {
                            stack.push(child);
                        }
                    }
                }
            }
        }
        
        return vars;
    }
}
