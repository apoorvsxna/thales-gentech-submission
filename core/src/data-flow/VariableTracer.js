import { GraphBuilder } from "./DataFlowGraph.js";

/**
 * Traces data flow through variables by analyzing assignments and data movement.
 * Builds a graph representation of data flow for static analysis.
 */
export class VariableTracer {
	constructor(patternFinder) {
		this.patternFinder = patternFinder;
		this.scopeTypes = new Set([
			"function_declaration",
			"function_expression",
			"arrow_function",
			"block",
			"program",
		]);
	}

	/**
	 * Traces how data flows from given patterns through variable assignments
	 * @param {string} sourceCode - Source code to analyze
	 * @param {string|Array<string>} initialPatterns - Starting patterns to trace
	 * @returns {Promise<Array<Object>>} Found assignments with their metadata
	 */
	async traceVariableFlow(sourceCode, initialPatterns) {
		const graphBuilder = new GraphBuilder();
		const patterns = Array.isArray(initialPatterns)
			? initialPatterns
			: [initialPatterns];
		const assignments = new Set();
		const processedNodes = new Set();
		const graph = graphBuilder.getGraph();

		for (const pattern of patterns) {
			const targetMatches = await this.patternFinder.find(sourceCode, pattern);
			if (!targetMatches?.nodes?.length) continue;

			const targetNode = targetMatches.nodes[0].node;
			const initialVarNode = graphBuilder.createVariableNode(
				targetNode.text,
				targetNode,
				this.findEnclosingScope(targetNode),
			);

			await this.buildDataFlowGraph(
				sourceCode,
				targetNode,
				graphBuilder,
				processedNodes,
				assignments,
			);
		}

		// Convert graph paths to assignments for backward compatibility
		const allAssignments = new Set(assignments);
		const allNodes = Array.from(graph.nodes.values());

		for (const node of allNodes) {
			if (node.type === "variable") {
				const reachableNodes = graph.findNodesReachableFrom(node.id);
				for (const reachable of reachableNodes) {
					if (reachable.type === "variable" && reachable.astNode) {
						let current = reachable.astNode.parent;
						while (current) {
							if (this.isAssignmentNode(current)) {
								allAssignments.add({
									assignmentNode: current,
									identifier: this.extractIdentifier(current),
								});
								break;
							}
							current = current.parent;
						}
					}
				}
			}
		}

		return Array.from(allAssignments);
	}

	/**
	 * Constructs data flow graph from starting node
	 * @param {string} sourceCode - Source code to analyze
	 * @param {Object} startNode - AST node to start from
	 * @param {GraphBuilder} graphBuilder - Graph builder instance
	 * @param {Set<string>} processedNodes - Already processed nodes
	 * @param {Set<Object>} assignments - Collection of found assignments
	 * @returns {Promise<void>}
	 * @private
	 */
	async buildDataFlowGraph(
		sourceCode,
		startNode,
		graphBuilder,
		processedNodes,
		assignments,
	) {
		const nodesToProcess = [startNode];
		const graph = graphBuilder.getGraph();
		const startVarNode = graphBuilder.createVariableNode(
			startNode.text,
			startNode,
		);

		while (nodesToProcess.length > 0) {
			const currentNode = nodesToProcess.pop();
			if (processedNodes.has(currentNode.text)) continue;

			processedNodes.add(currentNode.text);
			const foundAssignments = await this.findAssignmentsUsingPattern(
				sourceCode,
				currentNode.text,
				currentNode,
			);

			for (const { assignmentNode, identifier } of foundAssignments) {
				assignments.add({ assignmentNode, identifier });

				if (identifier?.text) {
					const matches = await this.patternFinder.find(
						sourceCode,
						identifier.text,
					);
					if (matches?.nodes?.length) {
						const currentVarNode = graphBuilder.createVariableNode(
							currentNode.text,
							currentNode,
						);
						const targetVarNode = graphBuilder.createVariableNode(
							identifier.text,
							identifier,
						);

						// Add edges for data flow
						graphBuilder.addDataFlowEdge(
							graph.getNode(currentVarNode),
							graph.getNode(targetVarNode),
							"assignment",
						);

						// If this is a derived assignment (e.g., x = y + z), create operation node
						if (
							assignmentNode.type === "assignment_expression" &&
							assignmentNode.child(2)
						) {
							const rhsNode = assignmentNode.child(2);
							if (rhsNode.type !== "identifier") {
								const opNode = graphBuilder.createOperationNode(
									rhsNode.type,
									rhsNode,
								);
								graphBuilder.addDataFlowEdge(
									graph.getNode(currentVarNode),
									graph.getNode(opNode),
									"input",
								);
								graphBuilder.addDataFlowEdge(
									graph.getNode(opNode),
									graph.getNode(targetVarNode),
									"output",
								);
							}
						}

						nodesToProcess.push(matches.nodes[0].node);
					}
				}
			}
		}
	}

	/**
	 * Finds assignments where pattern appears in right-hand side
	 * @param {string} sourceCode - Source code to analyze
	 * @param {string} pattern - Pattern to search for
	 * @param {Object} scopeNode - Node defining search scope
	 * @returns {Promise<Array<Object>>} Found assignments
	 * @private
	 */
	async findAssignmentsUsingPattern(sourceCode, pattern, scopeNode) {
		const matches =
			(await this.patternFinder.find(sourceCode, pattern))?.nodes || [];
		const assignments = [];

		for (const match of matches) {
			let currentNode = match.node;

			while (currentNode?.parent) {
				if (
					this.isAssignmentNode(currentNode.parent) &&
					this.isInRightHandSide(match.node, currentNode.parent)
				) {
					if (this.isInValidScope(currentNode.parent, scopeNode)) {
						const identifier = this.extractIdentifier(currentNode.parent);
						assignments.push({
							assignmentNode: currentNode.parent,
							identifier,
						});
					}
					break;
				}
				currentNode = currentNode.parent;
			}
		}

		return assignments;
	}

	/**
	 * Checks if node is an assignment
	 * @param {Object} node - AST node to check
	 * @returns {boolean} True if node represents an assignment
	 * @private
	 */
	isAssignmentNode(node) {
		return (
			node.type === "variable_declarator" ||
			node.type === "assignment_expression" ||
			(node.type === "object_pattern" &&
				node.parent?.type === "variable_declarator")
		);
	}

	isInRightHandSide(node, assignmentNode) {
		const rhsNode = assignmentNode?.child(2);
		if (!rhsNode) return false;

		const stack = [rhsNode];
		while (stack.length > 0) {
			const current = stack.pop();
			if (current === node) return true;

			for (let i = 0; i < current.childCount; i++) {
				const child = current.child(i);
				if (child) stack.push(child);
			}
		}
		return false;
	}

	/**
	 * Extracts identifier from assignment node
	 * @param {Object} assignmentNode - Assignment AST node
	 * @returns {Object|null} Identifier node if found
	 * @private
	 */
	extractIdentifier(assignmentNode) {
		const lhsNode = assignmentNode?.child(0);
		if (!lhsNode) return null;

		if (lhsNode.type === "object_pattern") {
			return lhsNode.child(1) || null;
		}
		return lhsNode;
	}

	/**
	 * Checks if assignment is in valid scope relative to target
	 * @param {Object} assignmentNode - Assignment AST node
	 * @param {Object} targetNode - Target AST node
	 * @returns {boolean} True if assignment is in valid scope
	 * @private
	 */
	isInValidScope(assignmentNode, targetNode) {
		const assignmentScope = this.findEnclosingScope(assignmentNode);
		const targetScope = this.findEnclosingScope(targetNode);

		if (!assignmentScope || !targetScope) return false;
		return this.isNodeDescendant(assignmentScope, targetScope);
	}

	findEnclosingScope(node) {
		let current = node;
		while (current) {
			if (this.scopeTypes.has(current.type)) {
				return current;
			}
			current = current.parent;
		}
		return null;
	}

	isNodeDescendant(ancestor, descendant) {
		let current = descendant;
		while (current) {
			// Comparing using text and type as they're more reliable across different parses
			if (current.text === ancestor.text && current.type === ancestor.type) {
				return true;
			}
			current = current.parent;
		}
		return false;
	}
}
