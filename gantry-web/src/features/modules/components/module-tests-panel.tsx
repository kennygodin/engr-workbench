import { useState } from "react";
import { ConfirmAction } from "@/components/common/confirm-action";
import {
  RiAddLine,
  RiDeleteBinLine,
  RiFlashlightLine,
  RiSearchLine,
} from "@remixicon/react";

import { OptionSelect, plainOptions } from "@/components/common/option-select";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/empty-state";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { Textarea } from "@/components/ui/textarea";

import type { Module, TestCase } from "@/lib/types";
import {
  useCreateTestCase,
  useDeleteTestCase,
  useRecordTestResult,
  useScanTestCases,
  useUpdateTestCase,
} from "../api";
import { ACTOR } from "../actor";

export function TestsPanel({ module }: { module: Module }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [recording, setRecording] = useState<string | null>(null);
  const [status, setStatus] = useState("pass");
  const [output, setOutput] = useState("");
  const create = useCreateTestCase(module.repoId, module.id);
  const remove = useDeleteTestCase(module.repoId, module.id);
  const rename = useUpdateTestCase(module.id);
  const record = useRecordTestResult(module.repoId, module.id);
  const scan = useScanTestCases(module.id);
  const cases = module.testCases ?? [];

  const scanButton = (
    <Button
      variant="outline"
      size="sm"
      disabled={scan.isPending || !module.testFiles?.length}
      onClick={() =>
        scan.mutate(undefined, {
          onSuccess: (result) =>
            toast.success(
              `Read ${result.total} test cases (${result.added} new, ${result.removed} removed)`,
            ),
          onError: (error) => toast.error(error.message),
        })
      }
    >
      {scan.isPending ? <Spinner /> : <RiSearchLine data-icon="inline-start" />}
      Scan test files
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Add a test case</CardTitle>
          <CardDescription>
            Keep the catalog's acceptance tests alongside the feature they
            cover.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Test case name"
          />
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What should this test verify?"
            className="min-h-16"
          />
          <Button
            size="sm"
            className="self-start"
            disabled={create.isPending || !name.trim()}
            onClick={() =>
              create.mutate(
                {
                  name: name.trim(),
                  description: description.trim(),
                  actor: ACTOR,
                },
                {
                  onSuccess: () => {
                    setName("");
                    setDescription("");
                    toast.success("Test case added");
                  },
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            <RiAddLine data-icon="inline-start" />
            Add test case
          </Button>
        </CardContent>
      </Card>

      {cases.length === 0 ? (
        <EmptyState
          icon={<RiFlashlightLine />}
          title="No test cases yet"
          description={
            module.testFiles?.length
              ? "Scan this module's test files to list their cases, or add one above."
              : "No test files were found for this module. Add a case above."
          }
          action={module.testFiles?.length ? scanButton : undefined}
        />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex justify-end">{scanButton}</div>
          <div className="border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Test case</TableHead>
                  <TableHead className="w-28">Latest result</TableHead>
                  <TableHead className="w-64">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cases.map((testCase) => (
                  <TestCaseRow
                    key={testCase.id}
                    testCase={testCase}
                    recording={recording === testCase.id}
                    status={status}
                    output={output}
                    onStatus={setStatus}
                    onOutput={setOutput}
                    onRecord={() => {
                      record.mutate(
                        {
                          id: testCase.id,
                          status,
                          output: output.trim() || undefined,
                          actor: ACTOR,
                        },
                        {
                          onSuccess: () => {
                            setRecording(null);
                            setOutput("");
                            toast.success("Result recorded");
                          },
                          onError: (error) => toast.error(error.message),
                        },
                      );
                    }}
                    onToggleRecord={() =>
                      setRecording(
                        recording === testCase.id ? null : testCase.id,
                      )
                    }
                    onDelete={() =>
                      remove.mutate(testCase.id, {
                        onSuccess: () => toast.success("Test case removed"),
                        onError: (error) => toast.error(error.message),
                      })
                    }
                    onRename={(next) =>
                      rename.mutate(
                        {
                          id: testCase.id,
                          actor: ACTOR,
                          name: next,
                          description: testCase.description,
                        },
                        {
                          onSuccess: () => toast.success("Test case saved"),
                          onError: (error) => toast.error(error.message),
                        },
                      )
                    }
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}

export function TestCaseRow({
  testCase,
  recording,
  status,
  output,
  onStatus,
  onOutput,
  onRecord,
  onToggleRecord,
  onDelete,
  onRename,
}: {
  testCase: TestCase;
  recording: boolean;
  status: string;
  output: string;
  onStatus: (value: string) => void;
  onOutput: (value: string) => void;
  onRecord: () => void;
  onToggleRecord: () => void;
  onDelete: () => void;
  onRename: (name: string) => void;
}) {
  const [name, setName] = useState(testCase.name);
  const latest = testCase.results[0];

  return (
    <TableRow>
      <TableCell>
        <div className="flex flex-col gap-1">
          <Input
            className="h-7 max-w-xl"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              if (name.trim() && name !== testCase.name) onRename(name.trim());
            }}
          />
          <span className="text-muted-foreground text-2xs flex items-center gap-2">
            {testCase.source === "index" && (
              <Badge variant="outline" className="text-3xs">
                from code
              </Badge>
            )}
            {testCase.description}
          </span>
        </div>
      </TableCell>
      <TableCell>
        {latest ? (
          <Badge
            variant={latest.status === "pass" ? "default" : "destructive"}
            className="text-3xs"
          >
            {latest.status}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-2xs">not run</span>
        )}
      </TableCell>
      <TableCell>
        {recording ? (
          <div className="flex flex-col gap-1">
            <div className="flex gap-1">
              <OptionSelect
                size="sm"
                value={status}
                options={plainOptions(["pass", "fail", "skipped"])}
                onChange={onStatus}
              />
              <Button size="icon-xs" onClick={onRecord}>
                Save
              </Button>
              <Button size="icon-xs" variant="ghost" onClick={onToggleRecord}>
                ✕
              </Button>
            </div>
            <Input
              className="h-7"
              value={output}
              onChange={(event) => onOutput(event.target.value)}
              placeholder="Output (optional)"
            />
          </div>
        ) : (
          <div className="flex gap-1">
            <Button size="xs" variant="outline" onClick={onToggleRecord}>
              Record result
            </Button>
            <ConfirmAction
              trigger={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Delete test case"
                >
                  <RiDeleteBinLine />
                </Button>
              }
              title="Delete this test case?"
              description="Its recorded results are removed too."
              confirmLabel="Delete"
              destructive
              onConfirm={onDelete}
            />
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}
