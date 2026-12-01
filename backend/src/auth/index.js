import { createAuthenticate } from "./authenticate.js";
import { createAuthRouters } from "./router.js";
import { createTokenService } from "./tokens.js";
import { createUserModel } from "./User.js";

// One call that gives the shared server everything from the auth module:
//
//   const auth = createAuthModule({ connection, jwtSecret, jwtExpiresIn });
//   app.use('/api/auth', auth.routers.auth);
//   app.use('/api/users', auth.routers.users);
//   // pass auth.authenticate to every protected router (Shawki's, Kareem's)
export function createAuthModule({ connection, jwtSecret, jwtExpiresIn }) {
  const User = createUserModel(connection);
  const tokens = createTokenService({
    secret: jwtSecret,
    expiresIn: jwtExpiresIn,
  });
  const authenticate = createAuthenticate({ User, tokens });
  const routers = createAuthRouters({ connection, User, tokens, authenticate });
  return { User, tokens, authenticate, routers };
}
