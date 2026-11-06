# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Package scaffold (spec unit U1): the `agent-pane` entry with `--version` and `--help`, build,
  tests, CI, and a check that packs, installs and runs the real tarball.
- The event 0.3, theme 0.3 and layout 0.1 schemas, byte-identical to the reviewed drafts at spec
  commit `9b11f11`. The spec folder keeps its copies because six prototype scripts read them; a
  change to a contract lands here first.
