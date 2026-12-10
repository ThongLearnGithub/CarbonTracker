"""Create an administrator account for the web admin console, or promote/reset an existing one.

    python -m scripts.create_admin admin@example.com "Admin Name"      # asks for a password (email + password sign-in)
    python -m scripts.create_admin you@gmail.com --google               # promote an account that signs in with Google

--google only changes the role of an account that already exists (sign in with Google once first);
no password is set or changed. Run from carbon_backend.
"""
import argparse
import getpass
import sys

from app.core.enums import Role
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import User
from app.services.auth_service import find_user_by_email


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("email")
    parser.add_argument("full_name", nargs="?", default="Admin Manager")
    parser.add_argument("--google", action="store_true", help="promote an existing Google/Firebase account, no password")
    args = parser.parse_args()

    with SessionLocal() as db:
        user = find_user_by_email(db, args.email)
        if args.google:
            if user is None:
                sys.exit(f"No account for {args.email}. Sign in with Google on the console or app once, then run this again.")
        else:
            password = getpass.getpass("Password (min 8 characters): ")
            if len(password) < 8 or password != getpass.getpass("Repeat password: "):
                sys.exit("Passwords must match and be at least 8 characters.")
            if user is None:
                user = User(email=args.email, full_name=args.full_name, hashed_password="", role=Role.admin)
                db.add(user)
            user.hashed_password = hash_password(password)
        user.role = Role.admin
        user.is_active = True
        db.commit()
        how = "Sign in with Google" if args.google else "Sign in with this email and password"
        print(f"{user.email} is now an administrator. {how} on the web admin console.")


if __name__ == "__main__":
    main()
