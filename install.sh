#!/bin/bash
#
# OpenCode TSHook Plugin - Quick Install Script
# Usage: ./install.sh [-f|--force]
#   -f, --force    Force overwrite configuration files (with backup)

set -e

# Parse command line arguments
FORCE=false
while [[ $# -gt 0 ]]; do
    case $1 in
        -f|--force)
            FORCE=true
            shift
            ;;
        -h|--help)
            echo "Usage: $0 [-f|--force]"
            echo "  -f, --force    Force overwrite configuration files (with backup)"
            echo "  -h, --help     Show this help message"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            echo "Usage: $0 [-f|--force]"
            exit 1
            ;;
    esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_NAME="opencode-tshook"
OPENCODE_CONFIG_DIR="$HOME/.config/opencode"
OPENCODE_CONFIG_FILE="$OPENCODE_CONFIG_DIR/opencode.json"

echo "🔧 Installing OpenCode TSHook Plugin..."
if [ "$FORCE" = true ]; then
    echo "⚡ Force mode enabled: configuration will be overwritten"
fi
echo ""

# Check if opencode is installed
if ! command -v opencode &> /dev/null; then
    echo "⚠️  OpenCode is not installed or not in PATH"
    echo "Please install OpenCode first: https://opencode.ai/docs"
    exit 1
fi

echo "✅ OpenCode found: $(opencode --version)"

# Create config directory
mkdir -p "$OPENCODE_CONFIG_DIR"

# Build the plugin
echo ""
echo "📦 Building plugin..."
cd "$SCRIPT_DIR"
if command -v npm &> /dev/null; then
    npm install
    npm run build
    echo "✅ Build successful"
else
    echo "⚠️  npm not found, skipping build (you may need to build manually)"
fi

# Handle tshook.json configuration
TSHOOK_CONFIG="$OPENCODE_CONFIG_DIR/tshook.json"
TSHOOK_SOURCE="$SCRIPT_DIR/.opencode/tshook.json"

if [ -f "$TSHOOK_CONFIG" ]; then
    if [ "$FORCE" = true ]; then
        # Backup existing config
        BACKUP_FILE="$TSHOOK_CONFIG.backup.$(date +%Y%m%d%H%M%S)"
        cp "$TSHOOK_CONFIG" "$BACKUP_FILE"
        echo "💾 Existing config backed up to: $BACKUP_FILE"
        
        # Copy new config
        cp "$TSHOOK_SOURCE" "$TSHOOK_CONFIG"
        echo "✅ Configuration overwritten at: $TSHOOK_CONFIG"
    else
        echo "ℹ️  Configuration already exists: $TSHOOK_CONFIG"
        echo "   Use -f or --force to overwrite (with backup)"
    fi
else
    echo ""
    echo "📝 Creating default configuration..."
    cp "$TSHOOK_SOURCE" "$TSHOOK_CONFIG"
    echo "✅ Default config created at: $TSHOOK_CONFIG"
fi

# Update opencode.json
echo ""
echo "🔌 Registering plugin in OpenCode..."

if [ -f "$OPENCODE_CONFIG_FILE" ]; then
    # Backup existing config
    BACKUP_FILE="$OPENCODE_CONFIG_FILE.backup.$(date +%Y%m%d%H%M%S)"
    cp "$OPENCODE_CONFIG_FILE" "$BACKUP_FILE"
    echo "💾 OpenCode config backed up to: $BACKUP_FILE"
    
    # Check if plugin already registered
    if grep -q "opencode-tshook" "$OPENCODE_CONFIG_FILE" 2>/dev/null; then
        echo "✅ Plugin already registered in opencode.json"
    else
        # Add plugin to config
        # Use jq if available, otherwise manual edit
        if command -v jq &> /dev/null; then
            jq --arg path "$SCRIPT_DIR" '.plugin = (.plugin // []) | .plugin += [$path]' "$OPENCODE_CONFIG_FILE" > "$OPENCODE_CONFIG_FILE.tmp" && mv "$OPENCODE_CONFIG_FILE.tmp" "$OPENCODE_CONFIG_FILE"
        else
            echo "⚠️  jq not found. Please manually add the following to $OPENCODE_CONFIG_FILE:"
            echo ""
            echo '  "plugin": ["'$SCRIPT_DIR'"]'
            echo ""
        fi
        echo "✅ Plugin registered"
    fi
else
    echo "Creating new opencode.json..."
    cat > "$OPENCODE_CONFIG_FILE" <<EOF
{
  "\$schema": "https://opencode.ai/config.json",
  "plugin": ["$SCRIPT_DIR"]
}
EOF
    echo "✅ Created $OPENCODE_CONFIG_FILE"
fi

echo ""
echo "🎉 Installation complete!"
if [ "$FORCE" = true ]; then
    echo "⚡ Force mode was used, configuration files were overwritten"
    echo "💾 Check backup files in: $OPENCODE_CONFIG_DIR/"
fi
echo ""
echo "📋 Next steps:"
echo "   1. Edit config: $OPENCODE_CONFIG_DIR/tshook.json"
echo "   2. Run: opencode"
echo ""
echo "💡 To test notifications:"
echo "   - Start a task in OpenCode"
echo "   - Wait for it to complete or go idle"
echo "   - You should see a desktop notification"
echo ""
echo "🗑️  To uninstall manually:"
echo "   1. Remove plugin from OpenCode config:"
echo "      sed -i '/opencode-tshook/d' ~/.config/opencode/opencode.json"
echo "   2. Remove config file:"
echo "      rm ~/.config/opencode/tshook.json"
echo "   3. Remove plugin folder:"
echo "      rm -rf $SCRIPT_DIR"
echo ""
