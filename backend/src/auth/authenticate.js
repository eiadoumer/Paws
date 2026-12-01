import mongoose from "mongoose";
import { ApiError } from "../shared/errors.js";
import { isObjectIdString } from "../shared/constants.js";

// Shared authentication middleware for every protected route.
//
// It accepts "Authorization: Bearer <token>", verifies the signature and expiry, and
// checks that the account still exists and the token predates no password change.
// On success it sets the trusted identity that other modules use for ownership:
//
//   req.user = { id, role, shelterId, name }   // id and shelterId are ObjectId strings
//
// Never take an owner or user ID from the request body instead of req.user.
export function createAuthenticate({ User, tokens }) {
  return async function authenticate(req, _res, next) {
    const header = req.get("authorization") || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token)
      return next(new ApiError(401, "Log in to continue."));

    let claims;
    try {
      claims = tokens.verify(token);
    } catch (error) {
      const expired = error.name === "TokenExpiredError";
      return next(
        new ApiError(
          401,
          expired
            ? "Your session has expired. Please log in again."
            : "Your session is not valid. Please log in again.",
        ),
      );
    }

    if (!isObjectIdString(claims.sub))
      return next(
        new ApiError(401, "Your session is not valid. Please log in again."),
      );

    try {
      const user = await User.findById(new mongoose.Types.ObjectId(claims.sub))
        .select("+tokenVersion")
        .lean();
      if (!user || (user.tokenVersion ?? 0) !== (claims.ver ?? 0)) {
        return next(
          new ApiError(
            401,
            "Your session is no longer valid. Please log in again.",
          ),
        );
      }
      req.user = {
        id: String(user._id),
        role: user.role,
        shelterId: user.shelterId ? String(user.shelterId) : null,
        name: user.name,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}
