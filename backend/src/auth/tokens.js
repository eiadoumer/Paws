import jwt from "jsonwebtoken";

const ISSUER = "paws-api";
const AUDIENCE = "paws-web";

export function createTokenService({ secret, expiresIn = "2h" }) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a random string of at least 32 characters.",
    );
  }

  return {
    // The token says who the user is (sub) and which password generation it belongs to (ver).
    issue(user, tokenVersion = 0) {
      const accessToken = jwt.sign(
        { role: user.role, ver: tokenVersion },
        secret,
        {
          algorithm: "HS256",
          subject: String(user._id ?? user.id),
          issuer: ISSUER,
          audience: AUDIENCE,
          expiresIn,
        },
      );
      const { exp } = jwt.decode(accessToken);
      return {
        accessToken,
        tokenType: "Bearer",
        expiresAt: new Date(exp * 1000).toISOString(),
      };
    },

    // Throws jsonwebtoken's TokenExpiredError / JsonWebTokenError for bad tokens.
    verify(token) {
      return jwt.verify(token, secret, {
        algorithms: ["HS256"],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
    },
  };
}
