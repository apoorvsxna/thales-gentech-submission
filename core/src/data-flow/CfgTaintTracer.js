/**
 * Traces taint flow through a Control Flow Graph (CFG).
 */
export class CfgTaintTracer {
  constructor(contextMatcher) {
    this.contextMatcher = contextMatcher;
    this.allEdges = [];
    this.allNodes = [];
  }

  getAllNodes(flowProgram) {
    const nodes = [];
    if (flowProgram?.flowGraph?.nodes) {
      nodes.push(...flowProgram.flowGraph.nodes);
    }
    if (Array.isArray(flowProgram?.functions)) {
      flowProgram.functions.forEach(f => nodes.push(...(f.flowGraph?.nodes || [])));
    }
    return nodes;
  }

  getAllEdges(flowProgram) {
    const edges = [];
    if (flowProgram?.flowGraph?.edges) {
      edges.push(...flowProgram.flowGraph.edges);
    }
    if (Array.isArray(flowProgram?.functions)) {
      flowProgram.functions.forEach(f => edges.push(...(f.flowGraph?.edges || [])));
    }
    return edges;
  }

  async traceTaint(flowProgram, sourceEdge, rule, sanitizerMatches, sourceCode, nodeMapper) {
    this.allNodes = this.getAllNodes(flowProgram);
    this.allEdges = this.getAllEdges(flowProgram);

    // Create a fast lookup map from CFG Edge -> Sanitizer Match Info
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

    const taintStates = new Map();
    const worklist = [];
    this.allNodes.forEach(node => taintStates.set(node.id, new Set()));

    const initialTaint = this.getAssignedVariable(sourceEdge.data);
    if (!initialTaint) {
      console.warn(`[DEBUG] Source edge "${sourceEdge.label}" does not appear to assign to a variable.`);
      return taintStates;
    }
    
    console.log(`[DEBUG] Initial taint source: Variable '${initialTaint}' tainted at CFG edge ${sourceEdge.source.id}->${sourceEdge.target.id}`);
    
    const destinationNodeId = sourceEdge.target.id;
    const initialTaintSet = taintStates.get(destinationNodeId);
    if (!initialTaintSet) {
        console.error(`[FATAL] Could not find taint set for destination node ID: ${destinationNodeId}.`);
        return taintStates;
    }
    
    initialTaintSet.add(initialTaint);
    worklist.push(destinationNodeId);
    console.log(`[DEBUG] Initializing worklist with node [${destinationNodeId}]. Taint set: { ${initialTaint} }`);

    while (worklist.length > 0) {
      const currentNodeId = worklist.shift();
      const currentTaintSet = taintStates.get(currentNodeId);
      console.log(`[DEBUG] Processing node [${currentNodeId}]. Incoming taint: { ${[...currentTaintSet].join(', ')} }`);

      const outgoingEdges = this.allEdges.filter(e => e.source.id === currentNodeId);
      for (const edge of outgoingEdges) {
        const newTaints = await this.propagate(currentTaintSet, edge, rule, sanitizerEdgeMap, sourceCode);
        const destinationTaintSet = taintStates.get(edge.target.id);
        const originalSize = destinationTaintSet.size;
        newTaints.forEach(taint => destinationTaintSet.add(taint));

        if (destinationTaintSet.size > originalSize) {
          if (!worklist.includes(edge.target.id)) {
            worklist.push(edge.target.id);
          }
          console.log(`[DEBUG] Taint set for node [${edge.target.id}] CHANGED. New set: { ${[...destinationTaintSet].join(', ')} }. Adding to worklist.`);
        }
      }
    }

    console.log("[DEBUG] Taint tracing finished. Worklist is empty.");
    return taintStates;
  }

  async propagate(incomingTaintSet, edge, rule, sanitizerEdgeMap, sourceCode) {
    const astNode = edge.data;
    const resultingTaintSet = new Set(incomingTaintSet);
    if (!astNode) return resultingTaintSet;

    // 1. Check for Explicit Metavariable-Based Sanitizers
    if (sanitizerEdgeMap.has(edge)) {
        const sanitizerInfo = sanitizerEdgeMap.get(edge);
        const varToSanitizeName = sanitizerInfo.varToSanitize; // e.g., "$Y"
        const sanitizedVar = sanitizerInfo.metavariables[varToSanitizeName]; // e.g., "input1"
        
        if (sanitizedVar) {
            console.log(`[DEBUG]   Edge ${edge.source.id}->${edge.target.id} ("${edge.label}"): Taint KILLED for '${sanitizedVar}' by EXPLICIT SANITIZER.`);
            resultingTaintSet.delete(sanitizedVar);
            // A sanitizer is a terminal operation for taint on that variable.
            // It should override any standard propagation for this specific edge.
            return resultingTaintSet;
        }
    }

    // 2. Check for Propagators
    const propagators = Array.isArray(rule.propagator) ? rule.propagator : (rule.propagator ? [rule.propagator] : []);
    for (const prop of propagators) {
        const matches = await this.contextMatcher.findValidMatches(sourceCode, { pattern: prop.pattern });
        for (const match of matches) {
            if (match.node.startIndex >= astNode.start && match.node.endIndex <= astNode.end) {
                const usedVars = this.getUsedVariables(astNode);
                const isTainted = [...usedVars].some(v => incomingTaintSet.has(v));
                const varToPropagate = match.metavariables[prop.propagateTo];
                if (isTainted && varToPropagate) {
                    resultingTaintSet.add(varToPropagate);
                    console.log(`[DEBUG]   Edge ${edge.source.id}->${edge.target.id} ("${edge.label}"): Taint PROPAGATED to '${varToPropagate}' by PROPAGATOR.`);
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
        console.log(`[DEBUG]   Edge ${edge.source.id}->${edge.target.id} ("${edge.label}"): Taint PROPAGATED to '${assignedTo}'.`);
      } else {
        resultingTaintSet.delete(assignedTo);
        console.log(`[DEBUG]   Edge ${edge.source.id}->${edge.target.id} ("${edge.label}"): Taint KILLED for '${assignedTo}'.`);
      }
    }

    return resultingTaintSet;
  }
  
  getAssignedVariable(astNode) {
    if (!astNode) return null;
    if (astNode.type === 'AssignmentExpression') return astNode.left?.name;
    if (astNode.type === 'VariableDeclarator') return astNode.id?.name;
    return null;
  }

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