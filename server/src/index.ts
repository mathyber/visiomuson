import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync } from 'fs';
import { config } from './config.js';
import { PALETTES } from './render/palettes.js';

const VISIOMUSON_LOGO_SVG = 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgNDEzNyA0NTUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTIyOC40NzIgNDUxLjM4OUwwIDEzLjg4ODhIMTM0LjAyOEwxOTkuMzA2IDE0Ny45MTdDMjA1LjMyNCAxNTkuNDkxIDIxMC44OCAxNzEuMDY1IDIxNS45NzIgMTgyLjYzOUMyMjEuMDY1IDE5My43NSAyMjYuMTU3IDIwNi40ODIgMjMxLjI1IDIyMC44MzNDMjM2LjM0MyAyMDYuNDgyIDI0MS40MzUgMTkzLjc1IDI0Ni41MjggMTgyLjYzOUMyNTEuNjIgMTcxLjA2NSAyNTcuMTc2IDE1OS40OTEgMjYzLjE5NCAxNDcuOTE3TDMyOC40NzIgMTMuODg4OEg0NTYuOTQ0TDIyOC40NzIgNDUxLjM4OVoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNNTA3Ljg5OSA0MzAuNTU2VjEzLjg4ODhINjI4LjczM1Y0MzAuNTU2SDUwNy44OTlaIi8+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTg1OC4xNiA0NDQuNDQ0QzgyOS45MTkgNDQ0LjQ0NCA4MDEuMjE1IDQzOS44MTUgNzcyLjA0OSA0MzAuNTU2Qzc0My4zNDUgNDIxLjI5NiA3MjAuODkxIDQwOC43OTYgNzA0LjY4OCAzOTMuMDU2TDczNC41NDkgMjc5LjE2N0M3NDcuOTc1IDI5Ny42ODUgNzY2LjQ5MyAzMTMuODg5IDc5MC4xMDQgMzI3Ljc3OEM4MTQuMTc4IDM0MS42NjcgODM4Ljk0NyAzNDguNjExIDg2NC40MSAzNDguNjExQzg4MS41MzkgMzQ4LjYxMSA4OTMuODA4IDM0NS4zNyA5MDEuMjE1IDMzOC44ODlDOTA5LjA4NiAzMzIuNDA3IDkxMy4wMjEgMzI0LjUzNyA5MTMuMDIxIDMxNS4yNzhDOTEzLjAyMSAzMDQuNjMgOTA5LjA4NiAyOTYuOTkxIDkwMS4yMTUgMjkyLjM2MUM4OTMuMzQ1IDI4Ny4yNjggODg1LjI0MyAyODMuMTAyIDg3Ni45MSAyNzkuODYxTDgxOC41NzYgMjU3LjYzOUM4MDUuNjEzIDI1Mi41NDYgNzkwLjc5OSAyNDUuNjAyIDc3NC4xMzIgMjM2LjgwNkM3NTcuNDY1IDIyOC4wMDkgNzQyLjg4MiAyMTUuNTA5IDczMC4zODIgMTk5LjMwNkM3MTguMzQ1IDE4My4xMDIgNzEyLjMyNiAxNjEuODA2IDcxMi4zMjYgMTM1LjQxN0M3MTIuMzI2IDExMS4zNDMgNzE4LjM0NSA4OS4xMjA0IDczMC4zODIgNjguNzVDNzQyLjQxOSA0OC4zNzk2IDc1OS43OCAzMS45NDQ0IDc4Mi40NjUgMTkuNDQ0NUM4MDUuNjEzIDYuNDgxNSA4MzMuMzkxIDAgODY1Ljc5OSAwQzg5NS44OTEgMCA5MjMuOSA1LjA5MjUzIDk0OS44MjYgMTUuMjc3N0M5NzYuMjE1IDI1LjQ2MjkgOTk1LjQyOCAzNi44MDU2IDEwMDcuNDcgNDkuMzA1NUw5NzkuNjg4IDE1OS4wMjhDOTYzLjk0NyAxMzguNjU3IDk0NS4xOTcgMTIzLjE0OCA5MjMuNDM4IDExMi41QzkwMi4xNDEgMTAxLjM4OSA4ODEuNzcxIDk1LjgzMzQgODYyLjMyNiA5NS44MzM0Qzg0Ny41MTIgOTUuODMzNCA4MzYuNjMyIDk4Ljg0MjYgODI5LjY4OCAxMDQuODYxQzgyMi43NDMgMTEwLjg4IDgxOS4yNzEgMTE3LjgyNCA4MTkuMjcxIDEyNS42OTRDODE5LjI3MSAxMzEuNzEzIDgyMS41ODYgMTM3LjczMSA4MjYuMjE1IDE0My43NUM4MzEuMzA4IDE0OS4zMDYgODM5LjY0MSAxNTQuMzk4IDg1MS4yMTUgMTU5LjAyOEw5MDUuMzgyIDE3OS4xNjdDOTIxLjEyMyAxODQuNzIyIDkzNy43ODkgMTkyLjEzIDk1NS4zODIgMjAxLjM4OUM5NzMuNDM4IDIxMC42NDggOTg4LjcxNSAyMjMuNjExIDEwMDEuMjIgMjQwLjI3OEMxMDEzLjcyIDI1Ni40ODEgMTAxOS45NyAyNzguOTM1IDEwMTkuOTcgMzA3LjYzOUMxMDE5Ljk3IDM0Ny45MTcgMTAwNC45MiAzODAuNzg3IDk3NC44MjYgNDA2LjI1Qzk0NS4xOTcgNDMxLjcxMyA5MDYuMzA4IDQ0NC40NDQgODU4LjE2IDQ0NC40NDRaIi8+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTEwOTAuOTEgNDMwLjU1NlYxMy44ODg4SDEyMTEuNzRWNDMwLjU1NkgxMDkwLjkxWiIvPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik0xNTA4LjUzIDQ0NC40NDRDMTQ2Ny4zMiA0NDQuNDQ0IDE0MjkuNTkgNDM0LjQ5MSAxMzk1LjMzIDQxNC41ODNDMTM2MS4wNyAzOTQuNjc2IDEzMzMuNzYgMzY3LjgyNCAxMzEzLjM5IDMzNC4wMjhDMTI5My40OCAzMDAuMjMxIDEyODMuNTMgMjYyLjk2MyAxMjgzLjUzIDIyMi4yMjJDMTI4My41MyAxODEuMDE5IDEyOTMuNDggMTQzLjc1IDEzMTMuMzkgMTEwLjQxN0MxMzMzLjc2IDc2LjYyMDMgMTM2MS4wNyA0OS43Njg1IDEzOTUuMzMgMjkuODYxMUMxNDI5LjU5IDkuOTUzNjkgMTQ2Ny4zMiAwIDE1MDguNTMgMEMxNTUwLjIgMCAxNTg3LjkzIDkuOTUzNjkgMTYyMS43MiAyOS44NjExQzE2NTUuOTggNDkuNzY4NSAxNjgzLjA3IDc2LjYyMDMgMTcwMi45NyAxMTAuNDE3QzE3MjMuMzQgMTQzLjc1IDE3MzMuNTMgMTgxLjAxOSAxNzMzLjUzIDIyMi4yMjJDMTczMy41MyAyNjIuOTYzIDE3MjMuMzQgMzAwLjIzMSAxNzAyLjk3IDMzNC4wMjhDMTY4My4wNyAzNjcuODI0IDE2NTUuOTggMzk0LjY3NiAxNjIxLjcyIDQxNC41ODNDMTU4Ny45MyA0MzQuNDkxIDE1NTAuMiA0NDQuNDQ0IDE1MDguNTMgNDQ0LjQ0NFpNMTUwOC41MyAzMzYuMTExQzE1MjkuMzYgMzM2LjExMSAxNTQ4LjExIDMzMS4wMTkgMTU2NC43OCAzMjAuODMzQzE1ODEuOTEgMzEwLjY0OCAxNTk1LjMzIDI5Ni45OTEgMTYwNS4wNiAyNzkuODYxQzE2MTUuMjQgMjYyLjI2OCAxNjIwLjMzIDI0My4wNTYgMTYyMC4zMyAyMjIuMjIyQzE2MjAuMzMgMjAwLjkyNiAxNjE1LjI0IDE4MS43MTMgMTYwNS4wNiAxNjQuNTgzQzE1OTUuMzMgMTQ3LjQ1NCAxNTgxLjkxIDEzMy43OTYgMTU2NC43OCAxMjMuNjExQzE1NDguMTEgMTEzLjQyNiAxNTI5LjM2IDEwOC4zMzMgMTUwOC41MyAxMDguMzMzQzE0ODcuNyAxMDguMzMzIDE0NjguNzEgMTEzLjQyNiAxNDUxLjU4IDEyMy42MTFDMTQzNC45MiAxMzMuNzk2IDE0MjEuNDkgMTQ3LjQ1NCAxNDExLjMxIDE2NC41ODNDMTQwMS41OCAxODEuNzEzIDEzOTYuNzIgMjAwLjkyNiAxMzk2LjcyIDIyMi4yMjJDMTM5Ni43MiAyNDMuMDU2IDE0MDEuNTggMjYyLjI2OCAxNDExLjMxIDI3OS44NjFDMTQyMS40OSAyOTYuOTkxIDE0MzQuOTIgMzEwLjY0OCAxNDUxLjU4IDMyMC44MzNDMTQ2OC43MSAzMzEuMDE5IDE0ODcuNyAzMzYuMTExIDE1MDguNTMgMzM2LjExMVoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNMjYzNi44NCA0NDguNDQ1QzI2MDcuNjcgNDQ4LjQ0NSAyNTgwLjEzIDQ0MS41IDI1NTQuMiA0MjcuNjExQzI1MjguMjggNDEzLjI2IDI1MDcuMjEgMzkyLjY1OCAyNDkxLjAxIDM2NS44MDZDMjQ3NS4yNyAzMzguNDkxIDI0NjcuNCAzMDUuNjIxIDI0NjcuNCAyNjcuMTk1VjE3Ljg4OUgyNTg4LjIzVjI1MS4yMjNDMjU4OC4yMyAyNzQuMzcxIDI1OTUuMTcgMjk0Ljk3MiAyNjA5LjA2IDMxMy4wMjhDMjYyMy40MiAzMzEuMDg0IDI2NDMuMzIgMzQwLjExMSAyNjY4Ljc5IDM0MC4xMTFDMjY4OS42MiAzNDAuMTExIDI3MDguMTQgMzMyLjcwNCAyNzI0LjM0IDMxNy44ODlDMjc0MS4wMSAzMDIuNjExIDI3NDkuMzQgMjgwLjg1MiAyNzQ5LjM0IDI1Mi42MTFWMTcuODg5SDI4NzAuMTdWNDM0LjU1NkgyNzYwLjQ1VjM5MC44MDZDMjc0NS42NCA0MDkuMzI0IDI3MjcuMzUgNDIzLjY3NiAyNzA1LjU5IDQzMy44NjFDMjY4NC4zIDQ0My41ODQgMjY2MS4zOCA0NDguNDQ1IDI2MzYuODQgNDQ4LjQ0NVoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNMzA5OC44NiA0NDguNDQ1QzMwNzAuNjIgNDQ4LjQ0NSAzMDQxLjkyIDQ0My44MTUgMzAxMi43NSA0MzQuNTU2QzI5ODQuMDUgNDI1LjI5NyAyOTYxLjYgNDEyLjc5NyAyOTQ1LjM5IDM5Ny4wNTZMMjk3NS4yNSAyODMuMTY3QzI5ODguNjggMzAxLjY4NSAzMDA3LjIgMzE3Ljg4OSAzMDMwLjgxIDMzMS43NzhDMzA1NC44OCAzNDUuNjY3IDMwNzkuNjUgMzUyLjYxMSAzMTA1LjExIDM1Mi42MTFDMzEyMi4yNCAzNTIuNjExIDMxMzQuNTEgMzQ5LjM3MSAzMTQxLjkyIDM0Mi44ODlDMzE0OS43OSAzMzYuNDA4IDMxNTMuNzIgMzI4LjUzNyAzMTUzLjcyIDMxOS4yNzhDMzE1My43MiAzMDguNjMgMzE0OS43OSAzMDAuOTkxIDMxNDEuOTIgMjk2LjM2MUMzMTM0LjA1IDI5MS4yNjkgMzEyNS45NSAyODcuMTAyIDMxMTcuNjEgMjgzLjg2MUwzMDU5LjI4IDI2MS42MzlDMzA0Ni4zMiAyNTYuNTQ2IDMwMzEuNSAyNDkuNjAyIDMwMTQuODQgMjQwLjgwNkMyOTk4LjE3IDIzMi4wMDkgMjk4My41OSAyMTkuNTA5IDI5NzEuMDkgMjAzLjMwNkMyOTU5LjA1IDE4Ny4xMDIgMjk1My4wMyAxNjUuODA2IDI5NTMuMDMgMTM5LjQxN0MyOTUzLjAzIDExNS4zNDMgMjk1OS4wNSA5My4xMjA2IDI5NzEuMDkgNzIuNzUwMkMyOTgzLjEyIDUyLjM3OTkgMzAwMC40OCAzNS45NDQ3IDMwMjMuMTcgMjMuNDQ0N0MzMDQ2LjMyIDEwLjQ4MTcgMzA3NC4xIDQuMDAwMjQgMzEwNi41IDQuMDAwMjRDMzEzNi42IDQuMDAwMjQgMzE2NC42IDkuMDkyNzcgMzE5MC41MyAxOS4yNzhDMzIxNi45MiAyOS40NjMxIDMyMzYuMTMgNDAuODA1OCAzMjQ4LjE3IDUzLjMwNThMMzIyMC4zOSAxNjMuMDI4QzMyMDQuNjUgMTQyLjY1OCAzMTg1LjkgMTI3LjE0OCAzMTY0LjE0IDExNi41QzMxNDIuODUgMTA1LjM4OSAzMTIyLjQ3IDk5LjgzMzYgMzEwMy4wMyA5OS44MzM2QzMwODguMjIgOTkuODMzNiAzMDc3LjM0IDEwMi44NDMgMzA3MC4zOSAxMDguODYxQzMwNjMuNDUgMTE0Ljg4IDMwNTkuOTcgMTIxLjgyNCAzMDU5Ljk3IDEyOS42OTVDMzA1OS45NyAxMzUuNzEzIDMwNjIuMjkgMTQxLjczMiAzMDY2LjkyIDE0Ny43NUMzMDcyLjAxIDE1My4zMDYgMzA4MC4zNSAxNTguMzk4IDMwOTEuOTIgMTYzLjAyOEwzMTQ2LjA5IDE4My4xNjdDMzE2MS44MyAxODguNzIyIDMxNzguNDkgMTk2LjEzIDMxOTYuMDkgMjA1LjM4OUMzMjE0LjE0IDIxNC42NDggMzIyOS40MiAyMjcuNjExIDMyNDEuOTIgMjQ0LjI3OEMzMjU0LjQyIDI2MC40ODIgMzI2MC42NyAyODIuOTM1IDMyNjAuNjcgMzExLjYzOUMzMjYwLjY3IDM1MS45MTcgMzI0NS42MiAzODQuNzg3IDMyMTUuNTMgNDEwLjI1QzMxODUuOSA0MzUuNzEzIDMxNDcuMDEgNDQ4LjQ0NSAzMDk4Ljg2IDQ0OC40NDVaIi8+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTM1MzQuMzkgNDQ4LjQ0NUMzNDkzLjE5IDQ0OC40NDUgMzQ1NS40NSA0MzguNDkxIDM0MjEuMTkgNDE4LjU4NEMzMzg2Ljk0IDM5OC42NzYgMzM1OS42MiAzNzEuODI0IDMzMzkuMjUgMzM4LjAyOEMzMzE5LjM0IDMwNC4yMzIgMzMwOS4zOSAyNjYuOTYzIDMzMDkuMzkgMjI2LjIyM0MzMzA5LjM5IDE4NS4wMTkgMzMxOS4zNCAxNDcuNzUgMzMzOS4yNSAxMTQuNDE3QzMzNTkuNjIgODAuNjIwNiAzMzg2Ljk0IDUzLjc2ODcgMzQyMS4xOSAzMy44NjEzQzM0NTUuNDUgMTMuOTUzOSAzNDkzLjE5IDQuMDAwMjQgMzUzNC4zOSA0LjAwMDI0QzM1NzYuMDYgNC4wMDAyNCAzNjEzLjc5IDEzLjk1MzkgMzY0Ny41OCAzMy44NjEzQzM2ODEuODQgNTMuNzY4NyAzNzA4LjkzIDgwLjYyMDYgMzcyOC44MyAxMTQuNDE3QzM3NDkuMiAxNDcuNzUgMzc1OS4zOSAxODUuMDE5IDM3NTkuMzkgMjI2LjIyM0MzNzU5LjM5IDI2Ni45NjMgMzc0OS4yIDMwNC4yMzIgMzcyOC44MyAzMzguMDI4QzM3MDguOTMgMzcxLjgyNCAzNjgxLjg0IDM5OC42NzYgMzY0Ny41OCA0MTguNTg0QzM2MTMuNzkgNDM4LjQ5MSAzNTc2LjA2IDQ0OC40NDUgMzUzNC4zOSA0NDguNDQ1Wk0zNTM0LjM5IDM0MC4xMTFDMzU1NS4yMiAzNDAuMTExIDM1NzMuOTcgMzM1LjAxOSAzNTkwLjY0IDMyNC44MzRDMzYwNy43NyAzMTQuNjQ4IDM2MjEuMTkgMzAwLjk5MSAzNjMwLjkyIDI4My44NjFDMzY0MS4xIDI2Ni4yNjkgMzY0Ni4xOSAyNDcuMDU2IDM2NDYuMTkgMjI2LjIyM0MzNjQ2LjE5IDIwNC45MjYgMzY0MS4xIDE4NS43MTMgMzYzMC45MiAxNjguNTg0QzM2MjEuMTkgMTUxLjQ1NCAzNjA3Ljc3IDEzNy43OTcgMzU5MC42NCAxMjcuNjExQzM1NzMuOTcgMTE3LjQyNiAzNTU1LjIyIDExMi4zMzQgMzUzNC4zOSAxMTIuMzM0QzM1MTMuNTYgMTEyLjMzNCAzNDk0LjU3IDExNy40MjYgMzQ3Ny40NCAxMjcuNjExQzM0NjAuNzggMTM3Ljc5NyAzNDQ3LjM1IDE1MS40NTQgMzQzNy4xNyAxNjguNTg0QzM0MjcuNDQgMTg1LjcxMyAzNDIyLjU4IDIwNC45MjYgMzQyMi41OCAyMjYuMjIzQzM0MjIuNTggMjQ3LjA1NiAzNDI3LjQ0IDI2Ni4yNjkgMzQzNy4xNyAyODMuODYxQzM0NDcuMzUgMzAwLjk5MSAzNDYwLjc4IDMxNC42NDggMzQ3Ny40NCAzMjQuODM0QzM0OTQuNTcgMzM1LjAxOSAzNTEzLjU2IDM0MC4xMTEgMzUzNC4zOSAzNDAuMTExWiIvPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik0yMjM4LjI1IDEwLjU1NjVMMjQ1NyA0MjkuNTU3SDIzMjguNjdMMjI2Ni4xNyAzMDEuMTk2QzIyNjAuNDEgMjkwLjExMSAyMjU1LjA5IDI3OS4wMjcgMjI1MC4yMiAyNjcuOTQyQzIyNDUuMzQgMjU3LjMwMSAyMjQwLjQ2IDI0NS4xMDggMjIzNS41OSAyMzEuMzYzQzIyMzAuNzEgMjQ1LjEwOCAyMjI1Ljg0IDI1Ny4zMDEgMjIyMC45NiAyNjcuOTQyQzIyMTYuMDkgMjc5LjAyNyAyMjEwLjc3IDI5MC4xMTEgMjIwNSAzMDEuMTk2TDIxNDIuNSA0MjkuNTU3SDIwMTkuNUwyMjM4LjI1IDEwLjU1NjVaIi8+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTE5MjMuNzUgMTAuNTU2NUwyMTQyLjUgNDI5LjU1N0gyMDE0LjE4TDE5NTEuNjggMzAxLjE5NkMxOTQ1LjkxIDI5MC4xMTEgMTk0MC42IDI3OS4wMjcgMTkzNS43MiAyNjcuOTQyQzE5MzAuODQgMjU3LjMwMSAxOTI1Ljk3IDI0NS4xMDggMTkyMS4wOSAyMzEuMzYzQzE5MTYuMjIgMjQ1LjEwOCAxOTExLjM0IDI1Ny4zMDEgMTkwNi40NiAyNjcuOTQyQzE5MDEuNTkgMjc5LjAyNyAxODk2LjI3IDI5MC4xMTEgMTg5MC41MSAzMDEuMTk2TDE4MjguMDEgNDI5LjU1N0gxNzA1TDE5MjMuNzUgMTAuNTU2NVoiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNMjAxOS41IDQyOS41NTdIMjE0Mi41TDIwODEgMzExLjc1M0wyMDE5LjUgNDI5LjU1N1oiLz48cGF0aCBmaWxsPSIjZmZmZmZmIiBkPSJNNDEzNyA0NTVMMzg3NiAxOTBMMzkxNSAyMDBWNDQwLjkwNkgzODA1VjRMNDAzMyAyMTMuNVYxOC4wOTM4SDQxMzdWNDU1WiIvPjwvc3ZnPg==';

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
