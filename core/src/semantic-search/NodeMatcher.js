/**
 * A utility class for matching and comparing AST nodes with support for wildcards and metavariables.
 * Allows pattern matching on syntax trees with special handling for wildcards and variables.
 */
export class NodeMatcher {
  /** @type {string} Comment text that represents a wildcard match */
  static WILDCARD_SYMBOL = '$$$';

  /**
   * Checks if a node is a wildcard node.
   * @param {Object} node - The AST node to check
   * @param {string} node.type - The type of the node
   * @param {string} node.text - The text content of the node
   * @returns {boolean} True if the node is a wildcard comment
   */
  isWildcard(node) {
    return node && 
           node.text.trim() === NodeMatcher.WILDCARD_SYMBOL;
  }

  /**
   * Checks if a node is a metavariable (starts with $).
   * @param {Object} node - The AST node to check
   * @param {string} node.type - The type of the node
   * @param {string} node.text - The text content of the node
   * @returns {boolean} True if the node is a metavariable
   */
  isMetavariable(node) {
    
    if(this.isWildcard(node)) {
      return false;
    }
    
    return node && node.type === 'identifier' && node.text.startsWith('$');
  }

  /**
   * Checks if a node is a semicolon.
   * @param {Object} node - The AST node to check
   * @param {string} node.type - The type of the node
   * @returns {boolean} True if the node is a semicolon
   */
  isSemicolonNode(node) {
    return node && node.type === ';';
  }

  /**
   * Checks if a node is a member expression.
   * @param {Object} node - The AST node to check
   * @param {string} node.type - The type of the node
   * @returns {boolean} True if the node is a member expression
   */
  isMemberExpression(node) {
    return node && node.type === 'member_expression';
  }

  /**
   * Gets the complete text content of a node and its children.
   * @param {Object} node - The AST node
   * @param {number} node.childCount - Number of child nodes
   * @param {Function} node.child - Function to get a child node at index
   * @param {boolean} node.isNamed - Whether the node is a named node
   * @param {string} node.text - The text content of the node
   * @returns {string} The concatenated text of the node and its children
   */
  getNodeText(node) {
    if (!node) return '';
    
    if (node.childCount === 0) {
      return node.text;
    }
    
    let text = '';
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child && (child.isNamed || !this.isSemicolonNode(child))) {
        text += this.getNodeText(child);
      }
    }
    return text;
  }

    /**
   * Extracts the object and property parts from a member expression node.
   * @param {Object} node - The member expression node to analyze
   * @param {string} node.type - The type of the node
   * @param {number} node.childCount - Number of child nodes
   * @param {Function} node.child - Function to get a child node at index
   * @returns {Object|null} Object containing the parts or null if invalid
   * @returns {Object} result.object - The object part of the member expression
   * @returns {Object} result.property - The property part of the member expression
   */
    getMemberParts(node) {
      if (!node || !this.isMemberExpression(node)) {
        return null;
      }
      
      // In a member expression, the structure is:
      // child(0): object
      // child(1): dot
      // child(2): property
      const object = node.child(0);
      const property = node.child(2);
      
      if (!object || !property) {
        return null;
      }
  
      let normalizedProperty = property;
      // Handle property_identifier nodes
      if (property.type === 'property_identifier') {
        normalizedProperty = {
          type: 'identifier',
          text: property.text,
          startIndex: property.startIndex,
          endIndex: property.endIndex,
          childCount: property.childCount,
          child: property.child,
          isNamed: property.isNamed
        };
      }
      
      return { object, property: normalizedProperty };
    }
  
    /**
     * Matches member expressions with support for nested members and metavariables.
     * @param {Object} sourceNode - The source member expression node
     * @param {Object} patternNode - The pattern member expression node
     * @param {Object} [currentMetavars={}] - Current metavariable bindings
     * @returns {Object} Result containing match status and metavariable bindings
     * @returns {boolean} result.matches - Whether the nodes match
     * @returns {Object} result.metavariables - Updated metavariable bindings
     */
    matchMemberExpression(sourceNode, patternNode, currentMetavars = {}) {
      const sourceParts = this.getMemberParts(sourceNode);
      const patternParts = this.getMemberParts(patternNode);
      
      if (!sourceParts || !patternParts) {
        return { matches: false, metavariables: currentMetavars };
      }
  
      let updatedMetavars = { ...currentMetavars };
  
      // Handle object part
      if (this.isMemberExpression(patternParts.object)) {
        if (!this.isMemberExpression(sourceParts.object)) {
          return { matches: false, metavariables: currentMetavars };
        }
        
        const objectResult = this.matchMemberExpression(
          sourceParts.object,
          patternParts.object,
          updatedMetavars
        );
        
        if (!objectResult.matches) {
          return { matches: false, metavariables: currentMetavars };
        }
        
        updatedMetavars = { ...updatedMetavars, ...objectResult.metavariables };
      } else if (this.isMetavariable(patternParts.object)) {
        const metavarName = patternParts.object.text;
        const objectText = this.getNodeText(sourceParts.object);
        
        if (updatedMetavars[metavarName] && updatedMetavars[metavarName] !== objectText) {
          return { matches: false, metavariables: currentMetavars };
        }
        
        updatedMetavars = { ...updatedMetavars, [metavarName]: objectText };
      } else {
        const objectResult = this.equalsWithMetavars(
          sourceParts.object,
          patternParts.object,
          updatedMetavars
        );
        
        if (!objectResult.matches) {
          return { matches: false, metavariables: currentMetavars };
        }
        
        updatedMetavars = { ...updatedMetavars, ...objectResult.metavariables };
      }
      
      // Handle property part
      if (this.isMetavariable(patternParts.property)) {
        const metavarName = patternParts.property.text;
        const propertyText = this.getNodeText(sourceParts.property);
        
        if (updatedMetavars[metavarName] && updatedMetavars[metavarName] !== propertyText) {
          return { matches: false, metavariables: currentMetavars };
        }
        
        updatedMetavars = { ...updatedMetavars, [metavarName]: propertyText };
      } else {
        const propertyResult = this.equalsWithMetavars(
          sourceParts.property,
          patternParts.property,
          updatedMetavars
        );
        
        if (!propertyResult.matches) {
          return { matches: false, metavariables: currentMetavars };
        }
        
        updatedMetavars = { ...updatedMetavars, ...propertyResult.metavariables };
      }
      
      return { 
        matches: true,
        metavariables: updatedMetavars
      };
    }

  /**
   * Compares two nodes with support for metavariables.
   * @param {Object} node1 - The source AST node
   * @param {Object} node2 - The pattern AST node
   * @param {Object} [currentMetavars={}] - Current metavariable bindings
   * @returns {Object} Result containing match status and metavariable bindings
   * @returns {boolean} result.matches - Whether the nodes match
   * @returns {Object} result.metavariables - Updated metavariable bindings
   * @returns {number} [result.consumedNodes] - Number of nodes consumed by wildcard
   */
  /**
   * Compares two nodes with support for metavariables.
   * @param {Object} node1 - The source AST node
   * @param {Object} node2 - The pattern AST node
   * @param {Object} [currentMetavars={}] - Current metavariable bindings
   * @returns {Object} Result containing match status and metavariable bindings
   * @returns {boolean} result.matches - Whether the nodes match
   * @returns {Object} result.metavariables - Updated metavariable bindings
   * @returns {number} [result.consumedNodes] - Number of nodes consumed by wildcard
   */
  equalsWithMetavars(node1, node2, currentMetavars = {}) {
    if (!node1 || !node2) return { matches: false };

    if (this.isSemicolonNode(node1) || this.isSemicolonNode(node2)) {
      return {
        matches: true,
        metavariables: currentMetavars
      };
    }

    if (this.isWildcard(node2)) {
      return {
        matches: true,
        metavariables: currentMetavars,
        consumedNodes: 0
      };
    }
    
    if (this.isMetavariable(node2)) {
      const metavarName = node2.text;
      const nodeText = this.getNodeText(node1);

      if (!currentMetavars[metavarName]) {
        return {
          matches: true,
          metavariables: { ...currentMetavars, [metavarName]: nodeText }
        };
      } else {
        return {
          matches: currentMetavars[metavarName] === nodeText,
          metavariables: currentMetavars
        };
      }
    }

    if (this.isMemberExpression(node2)) {
      if (!this.isMemberExpression(node1)) {
        return { matches: false, metavariables: currentMetavars };
      }
      return this.matchMemberExpression(node1, node2, currentMetavars);
    }
    
    // Normalize property_identifier to identifier for comparison
    const type1 = node1.type === 'property_identifier' ? 'identifier' : node1.type;
    const type2 = node2.type === 'property_identifier' ? 'identifier' : node2.type;
    
    if (type1 !== type2) {
      return { matches: false, metavariables: currentMetavars };
    }
    
    if (node1.childCount === 0) {
      return {
        matches: node1.text === node2.text,
        metavariables: currentMetavars
      };
    }
    
    return this.compareChildren(node1, node2, currentMetavars);
  }

  /**
   * Compares child nodes between two AST nodes.
   * @param {Object} node1 - The source AST node
   * @param {Object} node2 - The pattern AST node
   * @param {Object} currentMetavars - Current metavariable bindings
   * @returns {Object} Result containing match status and metavariable bindings
   * @returns {boolean} result.matches - Whether the children match
   * @returns {Object} result.metavariables - Updated metavariable bindings
   */
  compareChildren(node1, node2, currentMetavars) {
    let currentMetavariables = { ...currentMetavars };
    let sourceIndex = 0;
    let patternIndex = 0;
    
    while (patternIndex < node2.childCount) {
      // Skip semicolon nodes in pattern
      while (patternIndex < node2.childCount && 
             this.isSemicolonNode(node2.child(patternIndex))) {
        patternIndex++;
      }
      
      // Skip semicolon nodes in source
      while (sourceIndex < node1.childCount && 
             this.isSemicolonNode(node1.child(sourceIndex))) {
        sourceIndex++;
      }
      
      if (patternIndex >= node2.childCount) break;
      
      const patternChild = node2.child(patternIndex);
      
      if (this.isWildcard(patternChild)) {
        const result = this.handleWildcardMatch(
          node1,
          node2,
          sourceIndex,
          patternIndex,
          currentMetavariables
        );
        if (result.matches) return result;
        return { matches: false };
      } else {
        if (sourceIndex >= node1.childCount) {
          return { matches: false };
        }
        
        const sourceChild = node1.child(sourceIndex);
        const childResult = this.equalsWithMetavars(
          sourceChild,
          patternChild,
          currentMetavariables
        );
        
        if (!childResult.matches) {
          return { matches: false };
        }
        
        currentMetavariables = childResult.metavariables;
        sourceIndex++;
        patternIndex++;
      }
    }
    
    // Skip any remaining semicolon nodes in source
    while (sourceIndex < node1.childCount && 
           this.isSemicolonNode(node1.child(sourceIndex))) {
      sourceIndex++;
    }
    
    return {
      matches: sourceIndex === node1.childCount,
      metavariables: currentMetavariables
    };
  }

  /**
   * Handles matching of wildcard patterns against remaining nodes.
   * @param {Object} node1 - The source AST node
   * @param {Object} node2 - The pattern AST node
   * @param {number} sourceIndex - Current index in source node's children
   * @param {number} patternIndex - Current index in pattern node's children
   * @param {Object} currentMetavars - Current metavariable bindings
   * @returns {Object} Result containing match status and metavariable bindings
   * @returns {boolean} result.matches - Whether the wildcard pattern matches
   * @returns {Object} result.metavariables - Updated metavariable bindings
   */
  handleWildcardMatch(node1, node2, sourceIndex, patternIndex, currentMetavars) {
    const remainingPattern = node2.child(patternIndex + 1);
    if (!remainingPattern) {
      return {
        matches: true,
        metavariables: currentMetavars
      };
    }
    
    while (sourceIndex < node1.childCount) {
      // Skip semicolon nodes
      if (this.isSemicolonNode(node1.child(sourceIndex))) {
        sourceIndex++;
        continue;
      }
      
      const nextSourceNode = node1.child(sourceIndex);
      const nextResult = this.equalsWithMetavars(
        nextSourceNode,
        remainingPattern,
        currentMetavars
      );
      
      if (nextResult.matches) {
        return nextResult;
      }
      sourceIndex++;
    }
    return { matches: false };
  }
}