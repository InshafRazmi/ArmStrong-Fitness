# Armstrong Fitness

**An Offline-First Gym Management System Built for Real-World Operations.**

Armstrong Fitness is a desktop-first gym management application developed by **Inshaf Razmi**, under **RazAr Technologies**. It was built to address real operational needs in gym management and has been deployed for practical use at a gym in Matale, Sri Lanka.

The project combines local-first data management with cloud-based backend services to support reliable gym operations, even when internet connectivity is unavailable.

The long-term vision is to evolve Armstrong Fitness into a reusable, multi-tenant gym management SaaS platform.

---

## Why Armstrong Fitness?

Gym operations require reliable systems for managing members, memberships, attendance, payments, inventory and business records.

Many existing solutions depend heavily on continuous internet connectivity.

Armstrong Fitness takes a different approach:

- Core operations work locally.
- Business records are stored in a local SQLite database.
- Cloud synchronisation supports connected operation.
- The system is designed to recover and synchronise when connectivity returns.

The objective is simple: make gym management reliable, practical and accessible.

## Key Features

### Member Management
- Member registration and profile management.
- Member search and editing.
- NFC card assignment.
- Membership tracking.

### Membership Management
- Membership package management.
- Membership periods and expiry tracking.
- Membership status management.

### Attendance Management
- NFC-based attendance workflows.
- Manual check-in and check-out.
- Attendance records.

### Payments and Financial Management
- Payment recording.
- Receipt management.
- Payment allocation.
- Expense tracking.

### Sales and Inventory
- Product sales.
- Stock management.
- Stock adjustments.
- Inventory tracking.

### Reports and Administration
- Business reports.
- Date-filtered reporting.
- Audit records.
- Backup and restore functionality.

### Offline-First Architecture
- Local SQLite persistence.
- Local-first business operations.
- Synchronisation queue.
- Cloud synchronisation infrastructure.
- Data integrity and recovery mechanisms.

*Feature availability and production readiness may differ between the native desktop application and the browser demonstration. Refer to the technical documentation for current implementation status.*

---

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript |
| Desktop Framework | Tauri |
| Native Backend | Rust |
| Local Database | SQLite |
| API Backend | Fastify |
| Cloud Database | PostgreSQL |
| Authentication | Supabase Auth |
| Cloud Infrastructure | Supabase |
| CI/CD | GitHub Actions |

## System Architecture

Armstrong Fitness follows an offline-first desktop architecture.

**1. Desktop Application**

The React and TypeScript frontend runs inside a Tauri desktop application. Rust handles native functionality and local database operations.

**2. Local Data Storage**

SQLite stores business data locally, allowing the application to perform core operations without depending on an active internet connection.

**3. Backend Services**

A separate Fastify API provides backend functionality and communicates with Supabase PostgreSQL and authentication services.

**4. Synchronisation**

The application uses a local operation queue and server-side processing to support synchronisation when connectivity becomes available.

This architecture is designed to improve reliability and maintain data consistency across connected environments.

---

## Real-World Deployment

Armstrong Fitness was developed as a practical software solution rather than a tutorial or demonstration project.

It has been deployed for use in a real gym environment in Matale, Sri Lanka.

Developing for actual operational requirements helped shape the application's focus on:

- Reliable member management.
- Practical attendance workflows.
- Offline-first data access.
- Financial and inventory records.
- Data integrity and recovery.
- Real-world deployment considerations.

The project continues to undergo development, testing and improvements to its desktop packaging, backend integration and release readiness.

---

## Project Structure

```text
ArmStrong-Fitness/
│
├── Client/
│   ├── src/
│   ├── src-tauri/
│   ├── docs/
│   ├── scripts/
│   └── README.md
│
├── server/
│   ├── src/
│   ├── migrations/
│   ├── supabase/
│   └── README.md
│
└── .github/
    └── workflows/
```

## Documentation

For technical information and setup instructions:

- [Desktop Client Documentation](Client/README.md)
- [Backend Documentation](server/README.md)
- [Development Status](Client/STATUS.md)
- [Implementation Plan](Client/PLAN.md)
- [Windows Installation Guide](Client/docs/WINDOWS_INSTALLER.md)
- [Linux Installation Guide](Client/docs/ARCH_LINUX.md)
- [Native Authentication](Client/docs/NATIVE_SIGN_IN.md)

---

## Future Vision: RazAr Technologies

Armstrong Fitness is the foundation of a larger vision under RazAr Technologies.

The goal is to develop a reusable gym management SaaS platform that allows multiple gyms to operate independently through a centralised cloud infrastructure.

Planned development areas include:

- Multi-tenant gym management.
- Independent gym accounts and administration.
- Centralised cloud management.
- Improved synchronisation infrastructure.
- Scalable deployment and maintenance.
- Expanded reporting and business analytics.

These are future development goals and are not represented as fully released features.

---

## Maintainer

**Inshaf Razmi**

Founder & Developer — RazAr Technologies

- GitHub: [@InshafRazmi](https://github.com/InshafRazmi)

Armstrong Fitness is an independently developed software project maintained by its original developer.

---

## License

This repository is publicly accessible. However, no open-source licence has currently been declared.

Public visibility does not automatically grant permission to reuse, modify or redistribute the source code.

---

**RazAr Technologies**

*BUILDING SOLUTIONS. POWERING IDEAS.*
