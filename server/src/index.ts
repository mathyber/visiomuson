import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync } from 'fs';
import { config } from './config.js';
import { PALETTES } from './render/palettes.js';

const VISIOMUSON_LOGO_SVG = 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgNDEzNyA0NTUiIHdpZHRoPSI0MTM3IiBoZWlnaHQ9IjQ1NSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNMjI4LjQ3MiA0NTEuMzg5TDAgMTMuODg4OEgxMzQuMDI4TDE5OS4zMDYgMTQ3LjkxN0MyMDUuMzI0IDE1OS40OTEgMjEwLjg4IDE3MS4wNjUgMjE1Ljk3MiAxODIuNjM5QzIyMS4wNjUgMTkzLjc1IDIyNi4xNTcgMjA2LjQ4MiAyMzEuMjUgMjIwLjgzM0MyMzYuMzQzIDIwNi40ODIgMjQxLjQzNSAxOTMuNzUgMjQ2LjUyOCAxODIuNjM5QzI1MS42MiAxNzEuMDY1IDI1Ny4xNzYgMTU5LjQ5MSAyNjMuMTk0IDE0Ny45MTdMMzI4LjQ3MiAxMy44ODg4SDQ1Ni45NDRMMjI4LjQ3MiA0NTEuMzg5WiIvPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik01MDcuODk5IDQzMC41NTZWMTMuODg4OEg2MjguNzMzVjQzMC41NTZINTA3Ljg5OVoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNODU4LjE2IDQ0NC40NDRDODI5LjkxOSA0NDQuNDQ0IDgwMS4yMTUgNDM5LjgxNSA3NzIuMDQ5IDQzMC41NTZDNzQzLjM0NSA0MjEuMjk2IDcyMC44OTEgNDA4Ljc5NiA3MDQuNjg4IDM5My4wNTZMNzM0LjU0OSAyNzkuMTY3Qzc0Ny45NzUgMjk3LjY4NSA3NjYuNDkzIDMxMy44ODkgNzkwLjEwNCAzMjcuNzc4QzgxNC4xNzggMzQxLjY2NyA4MzguOTQ3IDM0OC42MTEgODY0LjQxIDM0OC42MTFDODgxLjUzOSAzNDguNjExIDg5My44MDggMzQ1LjM3IDkwMS4yMTUgMzM4Ljg4OUM5MDkuMDg2IDMzMi40MDcgOTEzLjAyMSAzMjQuNTM3IDkxMy4wMjEgMzE1LjI3OEM5MTMuMDIxIDMwNC42MyA5MDkuMDg2IDI5Ni45OTEgOTAxLjIxNSAyOTIuMzYxQzg5My4zNDUgMjg3LjI2OCA4ODUuMjQzIDI4My4xMDIgODc2LjkxIDI3OS44NjFMODE4LjU3NiAyNTcuNjM5QzgwNS42MTMgMjUyLjU0NiA3OTAuNzk5IDI0NS42MDIgNzc0LjEzMiAyMzYuODA2Qzc1Ny40NjUgMjI4LjAwOSA3NDIuODgyIDIxNS41MDkgNzMwLjM4MiAxOTkuMzA2QzcxOC4zNDUgMTgzLjEwMiA3MTIuMzI2IDE2MS44MDYgNzEyLjMyNiAxMzUuNDE3QzcxMi4zMjYgMTExLjM0MyA3MTguMzQ1IDg5LjEyMDQgNzMwLjM4MiA2OC43NUM3NDIuNDE5IDQ4LjM3OTYgNzU5Ljc4IDMxLjk0NDQgNzgyLjQ2NSAxOS40NDQ1QzgwNS42MTMgNi40ODE1IDgzMy4zOTEgMCA4NjUuNzk5IDBDODk1Ljg5MSAwIDkyMy45IDUuMDkyNTMgOTQ5LjgyNiAxNS4yNzc3Qzk3Ni4yMTUgMjUuNDYyOSA5OTUuNDI4IDM2LjgwNTYgMTAwNy40NyA0OS4zMDU1TDk3OS42ODggMTU5LjAyOEM5NjMuOTQ3IDEzOC42NTcgOTQ1LjE5NyAxMjMuMTQ4IDkyMy40MzggMTEyLjVDOTAyLjE0MSAxMDEuMzg5IDg4MS43NzEgOTUuODMzNCA4NjIuMzI2IDk1LjgzMzRDODQ3LjUxMiA5NS44MzM0IDgzNi42MzIgOTguODQyNiA4MjkuNjg4IDEwNC44NjFDODIyLjc0MyAxMTAuODggODE5LjI3MSAxMTcuODI0IDgxOS4yNzEgMTI1LjY5NEM4MTkuMjcxIDEzMS43MTMgODIxLjU4NiAxMzcuNzMxIDgyNi4yMTUgMTQzLjc1QzgzMS4zMDggMTQ5LjMwNiA4MzkuNjQxIDE1NC4zOTggODUxLjIxNSAxNTkuMDI4TDkwNS4zODIgMTc5LjE2N0M5MjEuMTIzIDE4NC43MjIgOTM3Ljc4OSAxOTIuMTMgOTU1LjM4MiAyMDEuMzg5Qzk3My40MzggMjEwLjY0OCA5ODguNzE1IDIyMy42MTEgMTAwMS4yMiAyNDAuMjc4QzEwMTMuNzIgMjU2LjQ4MSAxMDE5Ljk3IDI3OC45MzUgMTAxOS45NyAzMDcuNjM5QzEwMTkuOTcgMzQ3LjkxNyAxMDA0LjkyIDM4MC43ODcgOTc0LjgyNiA0MDYuMjVDOTQ1LjE5NyA0MzEuNzEzIDkwNi4zMDggNDQ0LjQ0NCA4NTguMTYgNDQ0LjQ0NFoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNMTA5MC45MSA0MzAuNTU2VjEzLjg4ODhIMTIxMS43NFY0MzAuNTU2SDEwOTAuOTFaIi8+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTE1MDguNTMgNDQ0LjQ0NEMxNDY3LjMyIDQ0NC40NDQgMTQyOS41OSA0MzQuNDkxIDEzOTUuMzMgNDE0LjU4M0MxMzYxLjA3IDM5NC42NzYgMTMzMy43NiAzNjcuODI0IDEzMTMuMzkgMzM0LjAyOEMxMjkzLjQ4IDMwMC4yMzEgMTI4My41MyAyNjIuOTYzIDEyODMuNTMgMjIyLjIyMkMxMjgzLjUzIDE4MS4wMTkgMTI5My40OCAxNDMuNzUgMTMxMy4zOSAxMTAuNDE3QzEzMzMuNzYgNzYuNjIwMyAxMzYxLjA3IDQ5Ljc2ODUgMTM5NS4zMyAyOS44NjExQzE0MjkuNTkgOS45NTM2OSAxNDY3LjMyIDAgMTUwOC41MyAwQzE1NTAuMiAwIDE1ODcuOTMgOS45NTM2OSAxNjIxLjcyIDI5Ljg2MTFDMTY1NS45OCA0OS43Njg1IDE2ODMuMDcgNzYuNjIwMyAxNzAyLjk3IDExMC40MTdDMTcyMy4zNCAxNDMuNzUgMTczMy41MyAxODEuMDE5IDE3MzMuNTMgMjIyLjIyMkMxNzMzLjUzIDI2Mi45NjMgMTcyMy4zNCAzMDAuMjMxIDE3MDIuOTcgMzM0LjAyOEMxNjgzLjA3IDM2Ny44MjQgMTY1NS45OCAzOTQuNjc2IDE2MjEuNzIgNDE0LjU4M0MxNTg3LjkzIDQzNC40OTEgMTU1MC4yIDQ0NC40NDQgMTUwOC41MyA0NDQuNDQ0Wk0xNTA4LjUzIDMzNi4xMTFDMTUyOS4zNiAzMzYuMTExIDE1NDguMTEgMzMxLjAxOSAxNTY0Ljc4IDMyMC44MzNDMTU4MS45MSAzMTAuNjQ4IDE1OTUuMzMgMjk2Ljk5MSAxNjA1LjA2IDI3OS44NjFDMTYxNS4yNCAyNjIuMjY4IDE2MjAuMzMgMjQzLjA1NiAxNjIwLjMzIDIyMi4yMjJDMTYyMC4zMyAyMDAuOTI2IDE2MTUuMjQgMTgxLjcxMyAxNjA1LjA2IDE2NC41ODNDMTU5NS4zMyAxNDcuNDU0IDE1ODEuOTEgMTMzLjc5NiAxNTY0Ljc4IDEyMy42MTFDMTU0OC4xMSAxMTMuNDI2IDE1MjkuMzYgMTA4LjMzMyAxNTA4LjUzIDEwOC4zMzNDMTQ4Ny43IDEwOC4zMzMgMTQ2OC43MSAxMTMuNDI2IDE0NTEuNTggMTIzLjYxMUMxNDM0LjkyIDEzMy43OTYgMTQyMS40OSAxNDcuNDU0IDE0MTEuMzEgMTY0LjU4M0MxNDAxLjU4IDE4MS43MTMgMTM5Ni43MiAyMDAuOTI2IDEzOTYuNzIgMjIyLjIyMkMxMzk2LjcyIDI0My4wNTYgMTQwMS41OCAyNjIuMjY4IDE0MTEuMzEgMjc5Ljg2MUMxNDIxLjQ5IDI5Ni45OTEgMTQzNC45MiAzMTAuNjQ4IDE0NTEuNTggMzIwLjgzM0MxNDY4LjcxIDMzMS4wMTkgMTQ4Ny43IDMzNi4xMTEgMTUwOC41MyAzMzYuMTExWiIvPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik0yNjM2Ljg0IDQ0OC40NDVDMjYwNy42NyA0NDguNDQ1IDI1ODAuMTMgNDQxLjUgMjU1NC4yIDQyNy42MTFDMjUyOC4yOCA0MTMuMjYgMjUwNy4yMSAzOTIuNjU4IDI0OTEuMDEgMzY1LjgwNkMyNDc1LjI3IDMzOC40OTEgMjQ2Ny40IDMwNS42MjEgMjQ2Ny40IDI2Ny4xOTVWMTcuODg5SDI1ODguMjNWMjUxLjIyM0MyNTg4LjIzIDI3NC4zNzEgMjU5NS4xNyAyOTQuOTcyIDI2MDkuMDYgMzEzLjAyOEMyNjIzLjQyIDMzMS4wODQgMjY0My4zMiAzNDAuMTExIDI2NjguNzkgMzQwLjExMUMyNjg5LjYyIDM0MC4xMTEgMjcwOC4xNCAzMzIuNzA0IDI3MjQuMzQgMzE3Ljg4OUMyNzQxLjAxIDMwMi42MTEgMjc0OS4zNCAyODAuODUyIDI3NDkuMzQgMjUyLjYxMVYxNy44ODlIMjg3MC4xN1Y0MzQuNTU2SDI3NjAuNDVWMzkwLjgwNkMyNzQ1LjY0IDQwOS4zMjQgMjcyNy4zNSA0MjMuNjc2IDI3MDUuNTkgNDMzLjg2MUMyNjg0LjMgNDQzLjU4NCAyNjYxLjM4IDQ0OC40NDUgMjYzNi44NCA0NDguNDQ1WiIvPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik0zMDk4Ljg2IDQ0OC40NDVDMzA3MC42MiA0NDguNDQ1IDMwNDEuOTIgNDQzLjgxNSAzMDEyLjc1IDQzNC41NTZDMjk4NC4wNSA0MjUuMjk3IDI5NjEuNiA0MTIuNzk3IDI5NDUuMzkgMzk3LjA1NkwyOTc1LjI1IDI4My4xNjdDMjk4OC42OCAzMDEuNjg1IDMwMDcuMiAzMTcuODg5IDMwMzAuODEgMzMxLjc3OEMzMDU0Ljg4IDM0NS42NjcgMzA3OS42NSAzNTIuNjExIDMxMDUuMTEgMzUyLjYxMUMzMTIyLjI0IDM1Mi42MTEgMzEzNC41MSAzNDkuMzcxIDMxNDEuOTIgMzQyLjg4OUMzMTQ5Ljc5IDMzNi40MDggMzE1My43MiAzMjguNTM3IDMxNTMuNzIgMzE5LjI3OEMzMTUzLjcyIDMwOC42MyAzMTQ5Ljc5IDMwMC45OTEgMzE0MS45MiAyOTYuMzYxQzMxMzQuMDUgMjkxLjI2OSAzMTI1Ljk1IDI4Ny4xMDIgMzExNy42MSAyODMuODYxTDMwNTkuMjggMjYxLjYzOUMzMDQ2LjMyIDI1Ni41NDYgMzAzMS41IDI0OS42MDIgMzAxNC44NCAyNDAuODA2QzI5OTguMTcgMjMyLjAwOSAyOTgzLjU5IDIxOS41MDkgMjk3MS4wOSAyMDMuMzA2QzI5NTkuMDUgMTg3LjEwMiAyOTUzLjAzIDE2NS44MDYgMjk1My4wMyAxMzkuNDE3QzI5NTMuMDMgMTE1LjM0MyAyOTU5LjA1IDkzLjEyMDYgMjk3MS4wOSA3Mi43NTAyQzI5ODMuMTIgNTIuMzc5OSAzMDAwLjQ4IDM1Ljk0NDcgMzAyMy4xNyAyMy40NDQ3QzMwNDYuMzIgMTAuNDgxNyAzMDc0LjEgNC4wMDAyNCAzMTA2LjUgNC4wMDAyNEMzMTM2LjYgNC4wMDAyNCAzMTY0LjYgOS4wOTI3NyAzMTkwLjUzIDE5LjI3OEMzMjE2LjkyIDI5LjQ2MzEgMzIzNi4xMyA0MC44MDU4IDMyNDguMTcgNTMuMzA1OEwzMjIwLjM5IDE2My4wMjhDMzIwNC42NSAxNDIuNjU4IDMxODUuOSAxMjcuMTQ4IDMxNjQuMTQgMTE2LjVDMzE0Mi44NSAxMDUuMzg5IDMxMjIuNDcgOTkuODMzNiAzMTAzLjAzIDk5LjgzMzZDMzA4OC4yMiA5OS44MzM2IDMwNzcuMzQgMTAyLjg0MyAzMDcwLjM5IDEwOC44NjFDMzA2My40NSAxMTQuODggMzA1OS45NyAxMjEuODI0IDMwNTkuOTcgMTI5LjY5NUMzMDU5Ljk3IDEzNS43MTMgMzA2Mi4yOSAxNDEuNzMyIDMwNjYuOTIgMTQ3Ljc1QzMwNzIuMDEgMTUzLjMwNiAzMDgwLjM1IDE1OC4zOTggMzA5MS45MiAxNjMuMDI4TDMxNDYuMDkgMTgzLjE2N0MzMTYxLjgzIDE4OC43MjIgMzE3OC40OSAxOTYuMTMgMzE5Ni4wOSAyMDUuMzg5QzMyMTQuMTQgMjE0LjY0OCAzMjI5LjQyIDIyNy42MTEgMzI0MS45MiAyNDQuMjc4QzMyNTQuNDIgMjYwLjQ4MiAzMjYwLjY3IDI4Mi45MzUgMzI2MC42NyAzMTEuNjM5QzMyNjAuNjcgMzUxLjkxNyAzMjQ1LjYyIDM4NC43ODcgMzIxNS41MyA0MTAuMjVDMzE4NS45IDQzNS43MTMgMzE0Ny4wMSA0NDguNDQ1IDMwOTguODYgNDQ4LjQ0NVoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNMzUzNC4zOSA0NDguNDQ1QzM0OTMuMTkgNDQ4LjQ0NSAzNDU1LjQ1IDQzOC40OTEgMzQyMS4xOSA0MTguNTg0QzMzODYuOTQgMzk4LjY3NiAzMzU5LjYyIDM3MS44MjQgMzMzOS4yNSAzMzguMDI4QzMzMTkuMzQgMzA0LjIzMiAzMzA5LjM5IDI2Ni45NjMgMzMwOS4zOSAyMjYuMjIzQzMzMDkuMzkgMTg1LjAxOSAzMzE5LjM0IDE0Ny43NSAzMzM5LjI1IDExNC40MTdDMzM1OS42MiA4MC42MjA2IDMzODYuOTQgNTMuNzY4NyAzNDIxLjE5IDMzLjg2MTNDMzQ1NS40NSAxMy45NTM5IDM0OTMuMTkgNC4wMDAyNCAzNTM0LjM5IDQuMDAwMjRDMzU3Ni4wNiA0LjAwMDI0IDM2MTMuNzkgMTMuOTUzOSAzNjQ3LjU4IDMzLjg2MTNDMzY4MS44NCA1My43Njg3IDM3MDguOTMgODAuNjIwNiAzNzI4LjgzIDExNC40MTdDMzc0OS4yIDE0Ny43NSAzNzU5LjM5IDE4NS4wMTkgMzc1OS4zOSAyMjYuMjIzQzM3NTkuMzkgMjY2Ljk2MyAzNzQ5LjIgMzA0LjIzMiAzNzI4LjgzIDMzOC4wMjhDMzcwOC45MyAzNzEuODI0IDM2ODEuODQgMzk4LjY3NiAzNjQ3LjU4IDQxOC41ODRDMzYxMy43OSA0MzguNDkxIDM1NzYuMDYgNDQ4LjQ0NSAzNTM0LjM5IDQ0OC40NDVaTTM1MzQuMzkgMzQwLjExMUMzNTU1LjIyIDM0MC4xMTEgMzU3My45NyAzMzUuMDE5IDM1OTAuNjQgMzI0LjgzNEMzNjA3Ljc3IDMxNC42NDggMzYyMS4xOSAzMDAuOTkxIDM2MzAuOTIgMjgzLjg2MUMzNjQxLjEgMjY2LjI2OSAzNjQ2LjE5IDI0Ny4wNTYgMzY0Ni4xOSAyMjYuMjIzQzM2NDYuMTkgMjA0LjkyNiAzNjQxLjEgMTg1LjcxMyAzNjMwLjkyIDE2OC41ODRDMzYyMS4xOSAxNTEuNDU0IDM2MDcuNzcgMTM3Ljc5NyAzNTkwLjY0IDEyNy42MTFDMzU3My45NyAxMTcuNDI2IDM1NTUuMjIgMTEyLjMzNCAzNTM0LjM5IDExMi4zMzRDMzUxMy41NiAxMTIuMzM0IDM0OTQuNTcgMTE3LjQyNiAzNDc3LjQ0IDEyNy42MTFDMzQ2MC43OCAxMzcuNzk3IDM0NDcuMzUgMTUxLjQ1NCAzNDM3LjE3IDE2OC41ODRDMzQyNy40NCAxODUuNzEzIDM0MjIuNTggMjA0LjkyNiAzNDIyLjU4IDIyNi4yMjNDMzQyMi41OCAyNDcuMDU2IDM0MjcuNDQgMjY2LjI2OSAzNDM3LjE3IDI4My44NjFDMzQ0Ny4zNSAzMDAuOTkxIDM0NjAuNzggMzE0LjY0OCAzNDc3LjQ0IDMyNC44MzRDMzQ5NC41NyAzMzUuMDE5IDM1MTMuNTYgMzQwLjExMSAzNTM0LjM5IDM0MC4xMTFaIi8+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTIyMzguMjUgMTAuNTU2NUwyNDU3IDQyOS41NTdIMjMyOC42N0wyMjY2LjE3IDMwMS4xOTZDMjI2MC40MSAyOTAuMTExIDIyNTUuMDkgMjc5LjAyNyAyMjUwLjIyIDI2Ny45NDJDMjI0NS4zNCAyNTcuMzAxIDIyNDAuNDYgMjQ1LjEwOCAyMjM1LjU5IDIzMS4zNjNDMjIzMC43MSAyNDUuMTA4IDIyMjUuODQgMjU3LjMwMSAyMjIwLjk2IDI2Ny45NDJDMjIxNi4wOSAyNzkuMDI3IDIyMTAuNzcgMjkwLjExMSAyMjA1IDMwMS4xOTZMMjE0Mi41IDQyOS41NTdIMjAxOS41TDIyMzguMjUgMTAuNTU2NVoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNMTkyMy43NSAxMC41NTY1TDIxNDIuNSA0MjkuNTU3SDIwMTQuMThMMTk1MS42OCAzMDEuMTk2QzE5NDUuOTEgMjkwLjExMSAxOTQwLjYgMjc5LjAyNyAxOTM1LjcyIDI2Ny45NDJDMTkzMC44NCAyNTcuMzAxIDE5MjUuOTcgMjQ1LjEwOCAxOTIxLjA5IDIzMS4zNjNDMTkxNi4yMiAyNDUuMTA4IDE5MTEuMzQgMjU3LjMwMSAxOTA2LjQ2IDI2Ny45NDJDMTkwMS41OSAyNzkuMDI3IDE4OTYuMjcgMjkwLjExMSAxODkwLjUxIDMwMS4xOTZMMTgyOC4wMSA0MjkuNTU3SDE3MDVMMTkyMy43NSAxMC41NTY1WiIvPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik0yMDE5LjUgNDI5LjU1N0gyMTQyLjVMMjA4MSAzMTEuNzUzTDIwMTkuNSA0MjkuNTU3WiIvPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik00MTM3IDQ1NUwzODc2IDE5MEwzOTE1IDIwMFY0NDAuOTA2SDM4MDVWNEw0MDMzIDIxMy41VjE4LjA5MzhINDEzN1Y0NTVaIi8+PC9zdmc+';

const app = Fastify({ logger: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../../dist');
const hasFrontendBuild = existsSync(path.join(distDir, 'index.html'));

// Ensure data directories exist on startup
mkdirSync(config.uploadsDir, { recursive: true });
mkdirSync(config.outputsDir, { recursive: true });

await app.register(cors, {
  origin: true, // reflects request Origin back — required for credentials: true
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

await app.register(cookie);

app.get('/api/config', async () => ({
  palettes: PALETTES,
  effects: ['spectrum', 'waveform', 'circular', 'neongrid', 'hypnovortex', 'colorsmoke', 'fire', 'tunnelribbons'] as const,
}));

// Route plugins
await app.register((await import('./auth/routes.js')).default, { prefix: '/api/auth' });
await app.register((await import('./projects/routes.js')).default, { prefix: '/api/projects' });
await app.register((await import('./render/routes.js')).default, { prefix: '/api/render' });

app.get('/api/health', async () => ({ ok: true }));

// Public demo project — no auth required, read-only
app.get('/api/projects/demo', async () => ({
  id: 'demo',
  name: 'Demo',
  audioFileName: undefined,
  createdAt: 0,
  updatedAt: 0,
  settings: {
    backgroundColor: '#060615',
    sensitivity: 1.1,
    smoothing: 0.82,
    aspectRatio: '16:9',
    transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 },
    layers: [
      // — background: hypnotic vortex, scaled up, low opacity
      { id: 'demo-1', layerType: 'effect', effect: 'hypnovortex', palette: 'synthwave', opacity: 0.38, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1.4, scaleX: 1, scaleY: 1 } },
      // — atmospheric color smoke
      { id: 'demo-2', layerType: 'effect', effect: 'colorsmoke', palette: 'fire', opacity: 0.55, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — tunnel depth effect
      { id: 'demo-3', layerType: 'effect', effect: 'tunnelribbons', palette: 'ocean', opacity: 0.42, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — circular spectrum ring, slightly scaled down so it fits inside
      { id: 'demo-4', layerType: 'effect', effect: 'circular', palette: 'neon', opacity: 0.8, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 0.72, scaleX: 1, scaleY: 1 } },
      // — spectrum bars (audio-reactive)
      { id: 'demo-5', layerType: 'effect', effect: 'spectrum', palette: 'neon', opacity: 0.88, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — waveform (hidden — shows the layer system)
      { id: 'demo-6', layerType: 'effect', effect: 'waveform', palette: 'synthwave', opacity: 0.5, blendMode: 'screen', visible: false,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — fire (hidden — toggle it on to see!)
      { id: 'demo-7', layerType: 'effect', effect: 'fire', palette: 'fire', opacity: 0.55, blendMode: 'lighter', visible: false,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — neon grid (hidden)
      { id: 'demo-8', layerType: 'effect', effect: 'neongrid', palette: 'ocean', opacity: 0.3, blendMode: 'screen', visible: false,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — logo image (visiomuson wordmark, white SVG)
      { id: 'demo-9', layerType: 'image', imageDataUrl: VISIOMUSON_LOGO_SVG, imageName: 'visiomuson.svg',
        fit: 'contain', pulse: true, pulseIntensity: 0.2, opacity: 0.92, blendMode: 'source-over', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: -15, scale: 0.55, scaleX: 1, scaleY: 1 } },
      // — subtitle text
      { id: 'demo-10', layerType: 'text', text: 'drop audio · press play', fontFamily: 'Arial', fontSize: 22, fontWeight: 'normal', fontStyle: 'normal',
        textColor: '#8888cc', textAlign: 'center', textDecoration: 'none',
        textStrokeEnabled: false, textStrokeColor: '#000000', textStrokeWidth: 3, textStrokeOpacity: 1,
        pulse: false, pulseIntensity: 0, opacity: 0.7, blendMode: 'source-over', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 18, scale: 1, scaleX: 1, scaleY: 1 } },
    ],
  },
}));

// Serve built frontend (same-origin) when available
if (hasFrontendBuild) {
  await app.register(fastifyStatic, {
    root: distDir,
    prefix: '/',
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.method === 'GET' && !request.url.startsWith('/api')) {
      return reply.sendFile('index.html');
    }
    return reply.status(404).send({ error: 'Not found' });
  });
}

await app.listen({ port: config.port, host: '0.0.0.0' });
