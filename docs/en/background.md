# Background

[한국어](../background.md) | **English**

## Purpose

A planning document should not survive only as a picture. It should survive as something that behaves the way it was planned. live-spec puts the screen spec next to the screen under development, and answers APIs that do not exist yet with mock responses, so the planned flow can be clicked through as designed.

## Planning documents live next to the code

Screen specs are YAML files, so they have git history like code and can be kept per plan (per branch).
Issue tracking and Q&A happen in the same place: comments left on the screen are filed as GitLab issues.

## Knowledge base

Plans that used to be drawn in Figma are carried over into a knowledge base (a JSON file of descriptions per screen). When the descriptions in Figma change, they are fetched again periodically and reflected in the per-screen descriptions.

Changes that were decided while handling issues but never made it back into Figma were collected from the issues, analysed, and written into the descriptions. This keeps Figma, the issues, and the running screen pointing at the same description.

Extracting the knowledge base from Figma and analysing issues happen outside this tool. live-spec reads the results, attaches them to the screen, and shows the change history.

## Comments

Comments were modelled on the comment features of Figma and Orca: pin a comment to an element or region of the screen, then continue with replies and resolve.
