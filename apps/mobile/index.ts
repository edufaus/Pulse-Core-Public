import { registerRootComponent } from 'expo';

import AppRoot from './AppRoot';

// registerRootComponent calls AppRegistry.registerComponent('main', () => AppRoot).
// AppRoot adds the Clerk auth gate around the app (and no-ops until a Clerk
// publishable key is configured).
registerRootComponent(AppRoot);
