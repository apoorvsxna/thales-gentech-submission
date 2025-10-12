/**
 * Handles pattern matching for data flow analysis.
 * Finds source/sink patterns and tracks data propagation through code.
 */
export class DataFlowMatcher {
	constructor(contextMatcher) {
		this.contextMatcher = contextMatcher;
	}

	/**
	 * Finds matches for given patterns in source code
	 * @param {string} sourceCode - Source code to analyze
	 * @param {Object|Array} patterns - Patterns to find
	 * @returns {Promise<Array<Object>>} Found pattern matches
	 */
	async findPatternMatches(sourceCode, patterns) {
		const matches = [];
		const patternsArray = Array.isArray(patterns) ? patterns : [patterns];

		for (const pattern of patternsArray) {
			try {
				const currentMatches = await this.contextMatcher.findValidMatches(
					sourceCode,
					{
						pattern: typeof pattern === "string" ? pattern : pattern.pattern,
					},
				);
				matches.push(...currentMatches);
			} catch (error) {
				console.warn(`Error matching pattern: ${error.message}`);
			}
		}

		return matches;
	}

	/**
	 * Finds variables propagated through defined patterns
	 * @param {string} sourceCode - Source code to analyze
	 * @param {Object|Array} propagatorPatterns - Propagation patterns
	 * @param {Array<string>} trackedPatterns - Currently tracked patterns
	 * @returns {Promise<Set<string>>} Propagated variables
	 */
	async findPropagatedVariables(
		sourceCode,
		propagatorPatterns,
		trackedPatterns,
	) {
		const propagatedVars = new Set();
		const patterns = Array.isArray(propagatorPatterns)
			? propagatorPatterns
			: [propagatorPatterns];

		for (const propagatorPattern of patterns) {
			if (!propagatorPattern?.pattern || !propagatorPattern?.propagateTo) {
				continue;
			}

			const metavarName = propagatorPattern.propagateTo.substring(1);
			const propagatorMatches = await this.contextMatcher.findValidMatches(
				sourceCode,
				{
					pattern: propagatorPattern.pattern,
				},
			);

			for (const propagatorMatch of propagatorMatches) {
				const hasTrackedVar = await this.containsAnyPattern(
					sourceCode,
					propagatorMatch.node,
					trackedPatterns,
				);

				if (hasTrackedVar && propagatorMatch.metavariables) {
					const varToPropagate =
						propagatorMatch.metavariables[propagatorPattern.propagateTo];
					if (varToPropagate) {
						propagatedVars.add(varToPropagate);
					}
				}
			}
		}

		return propagatedVars;
	}

	/**
	 * Finds sanitizer locations in code
	 * @param {string} sourceCode - Source code to analyze
	 * @param {Object|Array} sanitizerPatterns - Sanitizer patterns
	 * @param {Array<string>} trackedPatterns - Patterns being tracked
	 * @returns {Promise<Array<Object>>} Found sanitizer nodes
	 */
	async findSanitizerLocations(sourceCode, sanitizerPatterns, trackedPatterns) {
		const sanitizerNodes = [];

		if (!sanitizerPatterns) {
			return sanitizerNodes;
		}

		const patterns = Array.isArray(sanitizerPatterns)
			? sanitizerPatterns
			: [sanitizerPatterns];

		for (const sanitizerPattern of patterns) {
			const matches = await this.findPatternMatches(
				sourceCode,
				sanitizerPattern,
			);

			for (const match of matches) {
				const hasTrackedVar = await this.containsAnyPattern(
					sourceCode,
					match.node,
					trackedPatterns,
				);

				if (hasTrackedVar) {
					sanitizerNodes.push(match.node);
				}
			}
		}

		return sanitizerNodes;
	}

	/**
	 * Checks if any tracked pattern appears in container
	 * @param {string} sourceCode - Source code to analyze
	 * @param {Object} container - Container AST node
	 * @param {Array<string>} patterns - Patterns to check
	 * @returns {Promise<boolean>} True if pattern found in container
	 */
	async containsAnyPattern(sourceCode, container, patterns) {
		const patternsArray = Array.isArray(patterns) ? patterns : [patterns];

		for (const pattern of patternsArray) {
			const matches = await this.findPatternMatches(sourceCode, pattern);
			for (const match of matches) {
				if (this.isNodeContained(match.node, container)) {
					return true;
				}
			}
		}
		return false;
	}

	isNodeContained(node, container) {
		return (
			node.startIndex >= container.startIndex &&
			node.endIndex <= container.endIndex
		);
	}

	nodeComesFirst(node1, node2) {
		return node1.startIndex < node2.startIndex;
	}
}
